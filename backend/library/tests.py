from datetime import datetime, time, timedelta
from unittest.mock import patch
from django.test import TestCase
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APIClient
from .models import Seat, Reservation, blocking

User = get_user_model()


class BlockingTests(TestCase):
    def test_expired_row_still_exists_but_does_not_block(self):
        u = User.objects.create_user("student", password="pass12345")
        s = Seat.objects.create(label="Q-1", zone="Test", category="Quiet Zone")
        start = timezone.now() - timedelta(minutes=20)
        r = Reservation.objects.create(
            seat=s,
            student=u,
            starts_at=start,
            ends_at=start + timedelta(hours=1),
            checkin_code="AB12",
        )
        self.assertEqual(r.status, "reserved")
        self.assertEqual(r.effective_status, "released")
        self.assertFalse(r.is_blocking)
        self.assertFalse(blocking(Reservation.objects.filter(pk=r.pk)).exists())


class RoleApprovalAndCutoffTests(TestCase):
    def setUp(self):
        self.student = User.objects.create_user("stud1", password="secret123")
        self.student.profile.user_type = "student"
        self.student.profile.save()

        self.librarian = User.objects.create_user("lib1", password="secret123")
        self.librarian.profile.user_type = "librarian"
        self.librarian.profile.save()

        self.seat = Seat.objects.create(label="Q-10", zone="Reading Hall", category="Quiet Zone")
        self.client = APIClient()

    def test_eleven_to_twelve_slot_expires_at_10_50(self):
        d = timezone.localdate() + timedelta(days=1)
        at_10_49 = timezone.make_aware(datetime.combine(d, time(10, 49, 59)))
        at_10_50 = timezone.make_aware(datetime.combine(d, time(10, 50, 0)))
        slot_11_start = timezone.make_aware(datetime.combine(d, time(11, 0, 0)))
        slot_11_end = timezone.make_aware(datetime.combine(d, time(12, 0, 0)))

        with patch("library.views.timezone.now", return_value=at_10_49):
            res = self.client.get(f"/api/seats/{self.seat.id}/availability/?date={d.isoformat()}")
            slot_11 = next(x for x in res.data if x["start_time"] == "11:00")
            self.assertTrue(slot_11["is_free"])

        with patch("library.views.timezone.now", return_value=at_10_50):
            res = self.client.get(f"/api/seats/{self.seat.id}/availability/?date={d.isoformat()}")
            slot_11 = next(x for x in res.data if x["start_time"] == "11:00")
            self.assertFalse(slot_11["is_free"])
            self.assertEqual(slot_11["reason"], "expired")

            self.client.force_authenticate(user=self.student)
            book = self.client.post(
                "/api/reservations/",
                {
                    "seat": self.seat.id,
                    "starts_at": slot_11_start.isoformat().replace("+05:30", "+05:30"),
                    "ends_at": slot_11_end.isoformat(),
                },
                format="json",
            )
            self.assertEqual(book.status_code, 400)

    def test_student_books_pending_and_librarian_accepts_or_rejects(self):
        d = timezone.localdate() + timedelta(days=2)
        s_start = timezone.make_aware(datetime.combine(d, time(11, 0, 0)))
        s_end = timezone.make_aware(datetime.combine(d, time(12, 0, 0)))

        # Librarian cannot book student seats
        self.client.force_authenticate(user=self.librarian)
        lib_book = self.client.post(
            "/api/reservations/",
            {"seat": self.seat.id, "starts_at": s_start.isoformat(), "ends_at": s_end.isoformat()},
            format="json",
        )
        self.assertEqual(lib_book.status_code, 403)

        # Student creates booking -> pending status
        self.client.force_authenticate(user=self.student)
        res = self.client.post(
            "/api/reservations/",
            {"seat": self.seat.id, "starts_at": s_start.isoformat(), "ends_at": s_end.isoformat()},
            format="json",
        )
        self.assertEqual(res.status_code, 201)
        rid = res.data["id"]
        self.assertEqual(res.data["status"], "pending")

        # Student cannot accept their own booking
        self.assertEqual(self.client.post(f"/api/librarian/reservations/{rid}/accept/").status_code, 403)

        # Librarian accepts booking -> reserved
        self.client.force_authenticate(user=self.librarian)
        lst = self.client.get("/api/librarian/reservations/?status=pending")
        self.assertEqual(len(lst.data), 1)
        acc = self.client.post(f"/api/librarian/reservations/{rid}/accept/")
        self.assertEqual(acc.status_code, 200)
        self.assertEqual(acc.data["status"], "reserved")

        # Create a second booking and reject it -> frees slot
        s2_start = timezone.make_aware(datetime.combine(d, time(14, 0, 0)))
        s2_end = timezone.make_aware(datetime.combine(d, time(15, 0, 0)))
        self.client.force_authenticate(user=self.student)
        res2 = self.client.post(
            "/api/reservations/",
            {"seat": self.seat.id, "starts_at": s2_start.isoformat(), "ends_at": s2_end.isoformat()},
            format="json",
        )
        rid2 = res2.data["id"]

        self.client.force_authenticate(user=self.librarian)
        rej = self.client.post(f"/api/librarian/reservations/{rid2}/reject/")
        self.assertEqual(rej.status_code, 200)
        self.assertEqual(rej.data["status"], "rejected")

        # Slot 14:00 is free again
        avail = self.client.get(f"/api/seats/{self.seat.id}/availability/?date={d.isoformat()}")
        slot_14 = next(x for x in avail.data if x["start_time"] == "14:00")
        self.assertTrue(slot_14["is_free"])


class HealthEndpointTests(TestCase):
    def test_render_health_endpoint_reports_database_ready(self):
        response = self.client.get("/api/health/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "ok")
        self.assertEqual(response.json()["database"], "available")
