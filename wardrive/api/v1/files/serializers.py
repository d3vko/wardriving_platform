import os

from rest_framework import serializers
from rest_framework.reverse import reverse
from drf_yasg import openapi
from drf_yasg.utils import swagger_serializer_method

from apps.files.models import FilesUploaded
from apps.files.utils import safe_storage_name
from apps.wardriving import SourceDevice


class _SchemaOnlyUploadSerializer(serializers.Serializer):
    """Empty serializer used only for Swagger schema generation (avoids FileField inspection)."""

    pass


class FileUploadedListSerializer(serializers.ModelSerializer):
    class Meta:
        model = FilesUploaded
        fields = "__all__"
        read_only_fields = ["created_at"]


class FileUploadedReadSerializer(serializers.ModelSerializer):
    """
    Read-only view of the caller's own uploads. Exposes a stable API download URL
    instead of the raw storage URL (which may point to an internal MinIO host).
    """

    name = serializers.SerializerMethodField()
    size = serializers.SerializerMethodField()
    download_url = serializers.SerializerMethodField()

    class Meta:
        model = FilesUploaded
        fields = [
            "id",
            "name",
            "size",
            "device_source",
            "is_procesed",
            "hash_sha256",
            "created_at",
            "download_url",
        ]
        read_only_fields = fields

    def get_name(self, obj):
        return os.path.basename(obj.source.name) if obj.source else None

    def get_size(self, obj):
        # Never fail a listing because one object is missing/unreachable in storage.
        try:
            return obj.source.size if obj.source else None
        except Exception:
            return None

    def get_download_url(self, obj):
        request = self.context.get("request")
        return reverse(
            "rest:files-uploaded-download",
            kwargs={"pk": obj.pk},
            request=request,
        )


class MultipleFileUploadedCreateSerializer(serializers.Serializer):
    files = serializers.ListField(
        child=serializers.FileField(),
        write_only=True,
    )
    device_source = serializers.ChoiceField(choices=SourceDevice.AVAILABLE_CHOICES)

    def create(self, validated_data):
        files = validated_data.pop("files")
        device_source = validated_data.get("device_source")
        uploaded_by = self.context["request"].user.username

        instances = []
        for f in files:
            f.name = safe_storage_name(getattr(f, "name", "upload"))
            instances.append(
                FilesUploaded.objects.create(
                    source=f, device_source=device_source, uploaded_by=uploaded_by
                )
            )
        return instances
