"""
Tests for read access to uploaded files (list / retrieve / download).

Run inside the container:
    docker compose exec wardrive python wardrive/manage.py test api.v1.files.tests
"""

import shutil
import tempfile

from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.test import TestCase, override_settings
from rest_framework import status
from rest_framework.test import APIClient

from apps.files.models import FilesUploaded

User = get_user_model()

CSV_A = b"MAC,SSID\nAA:BB:CC:DD:EE:01,alice-net\n"
CSV_B = b"MAC,SSID\nAA:BB:CC:DD:EE:02,bob-net\n"


class FilesReadTestBase(TestCase):
    @classmethod
    def setUpClass(cls):
        cls._media = tempfile.mkdtemp(prefix="wardrive-test-media-")
        cls._override = override_settings(MEDIA_ROOT=cls._media)
        cls._override.enable()
        super().setUpClass()

    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        cls._override.disable()
        shutil.rmtree(cls._media, ignore_errors=True)

    def setUp(self):
        self.alice = User.objects.create_user(
            username="alice", email="alice@example.com", password="Pass12345!"
        )
        self.bob = User.objects.create_user(
            username="bob", email="bob@example.com", password="Pass12345!"
        )
        self.file_a = self._make_file("alice", "a.csv", CSV_A, "wifi_ble_android")
        self.file_a2 = self._make_file("alice", "lte.csv", CSV_A + b"x\n", "lte_android")
        self.file_b = self._make_file("bob", "b.csv", CSV_B, "wifi_ble_android")
        self.client = APIClient()

    def _make_file(self, owner, name, content, device_source):
        instance = FilesUploaded(uploaded_by=owner, device_source=device_source)
        instance.source.save(name, ContentFile(content), save=False)
        instance.save()
        return instance

    def _url(self, suffix=""):
        return "/v1/files-uploaded/" + suffix


class FilesListRetrieveTest(FilesReadTestBase):
    def test_requires_authentication(self):
        self.assertEqual(
            self.client.get(self._url()).status_code, status.HTTP_401_UNAUTHORIZED
        )

    def test_list_returns_only_own_files(self):
        self.client.force_authenticate(self.alice)
        res = self.client.get(self._url())
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        ids = {row["id"] for row in res.data["results"]}
        self.assertEqual(ids, {self.file_a.pk, self.file_a2.pk})

    def test_list_does_not_expose_storage_url_or_owner(self):
        self.client.force_authenticate(self.alice)
        row = self.client.get(self._url()).data["results"][0]
        self.assertNotIn("source", row)
        self.assertNotIn("uploaded_by", row)
        self.assertIn("download_url", row)
        self.assertTrue(row["download_url"].endswith("/download/"))

    def test_list_filter_by_device_source(self):
        self.client.force_authenticate(self.alice)
        res = self.client.get(self._url(), {"device_source": "lte_android"})
        self.assertEqual([r["id"] for r in res.data["results"]], [self.file_a2.pk])

    def test_retrieve_own_file(self):
        self.client.force_authenticate(self.alice)
        res = self.client.get(self._url(f"{self.file_a.pk}/"))
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["hash_sha256"], self.file_a.hash_sha256)

    def test_retrieve_other_users_file_is_404(self):
        self.client.force_authenticate(self.alice)
        res = self.client.get(self._url(f"{self.file_b.pk}/"))
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)

    def test_mutating_methods_are_not_allowed(self):
        self.client.force_authenticate(self.alice)
        url = self._url(f"{self.file_a.pk}/")
        self.assertEqual(
            self.client.delete(url).status_code, status.HTTP_405_METHOD_NOT_ALLOWED
        )
        self.assertEqual(
            self.client.patch(url, {}, format="json").status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )
        self.assertEqual(
            self.client.put(url, {}, format="json").status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )


class FilesDownloadTest(FilesReadTestBase):
    def test_download_requires_authentication(self):
        res = self.client.get(self._url(f"{self.file_a.pk}/download/"))
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_download_returns_original_bytes_as_attachment(self):
        self.client.force_authenticate(self.alice)
        res = self.client.get(self._url(f"{self.file_a.pk}/download/"))
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(b"".join(res.streaming_content), CSV_A)
        self.assertIn("attachment", res["Content-Disposition"])
        self.assertIn(".csv", res["Content-Disposition"])
        self.assertEqual(res["Content-Type"], "text/csv")

    def test_download_other_users_file_is_404(self):
        self.client.force_authenticate(self.alice)
        res = self.client.get(self._url(f"{self.file_b.pk}/download/"))
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)

    def test_download_ignores_accept_header(self):
        self.client.force_authenticate(self.alice)
        res = self.client.get(
            self._url(f"{self.file_a.pk}/download/"), HTTP_ACCEPT="text/csv"
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)

    def test_download_missing_object_in_storage_is_404(self):
        self.file_a.source.storage.delete(self.file_a.source.name)
        self.client.force_authenticate(self.alice)
        res = self.client.get(self._url(f"{self.file_a.pk}/download/"))
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
