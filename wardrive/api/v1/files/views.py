import mimetypes
import os

from django.http import FileResponse
from django.utils.translation import pgettext_lazy

from rest_framework import viewsets, permissions, status
from rest_framework.parsers import MultiPartParser
from rest_framework.decorators import parser_classes, action
from rest_framework.renderers import BaseRenderer
from rest_framework.response import Response
from rest_framework.views import APIView

from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema

from django_filters import rest_framework as filters

from .serializers import (
    FileUploadedListSerializer,
    FileUploadedReadSerializer,
    MultipleFileUploadedCreateSerializer,
    _SchemaOnlyUploadSerializer,
)

from apps.files.models import FilesUploaded
from apps.wardriving import SourceDevice
from api.utils import is_swagger_fake_view
from api.pagination import CustomPagination

DEVICE_SOURCE_VALUES = [value for value, _ in SourceDevice.AVAILABLE_CHOICES]

upload_params = [
    openapi.Parameter(
        name="files",
        in_=openapi.IN_FORM,
        type=openapi.TYPE_FILE,
        description="Multiple files",
        required=True,
        collectionFormat="multi",
    ),
    openapi.Parameter(
        name="device_source",
        in_=openapi.IN_FORM,
        type=openapi.TYPE_STRING,
        required=True,
        description="Source device. Use GET /api/v1/device-sources/ for allowed values.",
        enum=DEVICE_SOURCE_VALUES,
    ),
]


class PassthroughRenderer(BaseRenderer):
    """Lets the download action bypass JSON content negotiation (any Accept header)."""

    media_type = "*/*"
    format = ""
    charset = None
    render_style = "binary"

    def render(self, data, accepted_media_type=None, renderer_context=None):
        return data


@parser_classes([MultiPartParser])
class FilesUploadedViewSet(viewsets.ModelViewSet):
    lookup_field = "pk"
    queryset = FilesUploaded.objects.all()
    permission_classes = [
        permissions.IsAuthenticated,
    ]
    actions_serializers = {
        "list": FileUploadedReadSerializer,
        "retrieve": FileUploadedReadSerializer,
        "create": MultipleFileUploadedCreateSerializer,
    }
    pagination_class = CustomPagination
    filter_backends = [
        filters.DjangoFilterBackend,
    ]
    filterset_fields = ["device_source", "is_procesed"]
    # Read access (list/retrieve/download) is limited to the caller's own uploads.
    http_method_names = [
        "get",
        "post",
        "head",
        "options",
    ]

    def get_queryset(self):
        if is_swagger_fake_view(self):
            return FilesUploaded.objects.none()
        return FilesUploaded.objects.filter(
            uploaded_by=self.request.user.username
        ).order_by("-created_at", "-pk")

    def get_serializer_class(self):
        if is_swagger_fake_view(self) and self.action == "create":
            return _SchemaOnlyUploadSerializer
        return self.actions_serializers.get(self.action, FileUploadedListSerializer)

    @swagger_auto_schema(
        manual_parameters=upload_params,
        responses={201: "Files uploaded successfully"},
    )
    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        instances = serializer.save()
        data = FileUploadedListSerializer(instances, many=True).data
        return Response(data, status=status.HTTP_201_CREATED)

    @swagger_auto_schema(
        operation_description=(
            "Download the original file of one of your own uploads (attachment). "
            "Returns 404 for files uploaded by other users."
        ),
        responses={200: "File content", 404: "Not found"},
    )
    @action(
        detail=True,
        methods=["get"],
        url_path="download",
        renderer_classes=[PassthroughRenderer],
    )
    def download(self, request, pk=None):
        instance = self.get_object()  # scoped by get_queryset -> own files only
        try:
            handle = instance.source.open("rb")
        except (FileNotFoundError, OSError):
            return Response(
                {"detail": "File not available in storage."},
                status=status.HTTP_404_NOT_FOUND,
                content_type="application/json",
            )
        filename = os.path.basename(instance.source.name)
        content_type = mimetypes.guess_type(filename)[0] or "application/octet-stream"
        return FileResponse(
            handle,
            as_attachment=True,
            filename=filename,
            content_type=content_type,
        )


class DeviceSourceChoicesView(APIView):
    """Return allowed device_source values for file uploads."""

    permission_classes = [permissions.AllowAny]

    @swagger_auto_schema(
        operation_description="List allowed device_source values for the file upload endpoint.",
        responses={
            200: openapi.Response(
                description="List of choices",
                schema=openapi.Schema(
                    type=openapi.TYPE_OBJECT,
                    properties={
                        "device_source": openapi.Schema(
                            type=openapi.TYPE_ARRAY,
                            items=openapi.Schema(
                                type=openapi.TYPE_OBJECT,
                                properties={
                                    "value": openapi.Schema(type=openapi.TYPE_STRING),
                                    "label": openapi.Schema(type=openapi.TYPE_STRING),
                                },
                            ),
                        ),
                    },
                ),
            )
        },
    )
    def get(self, request):
        choices = [
            {"value": value, "label": label} for value, label in SourceDevice.AVAILABLE_CHOICES
        ]
        return Response({"device_source": choices})
