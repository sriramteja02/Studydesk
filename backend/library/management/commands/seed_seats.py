from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from library.models import Reservation, Seat, UserProfile

User = get_user_model()


class Command(BaseCommand):
    help = "Seed StudyDesk seats; demo users/history are available for local development only."

    def add_arguments(self, parser):
        parser.add_argument(
            "--with-history", action="store_true",
            help="Create sample reservation history (local development only).",
        )
        parser.add_argument(
            "--production", action="store_true",
            help="Create missing seats only; do not create demo accounts or overwrite existing seat data.",
        )

    def handle(self, *args, **opts):
        production = opts["production"]
        if production and opts["with_history"]:
            raise CommandError("--with-history cannot be combined with --production.")

        librarian = None
        student = None
        if production:
            # Older deployments may already contain the publicly documented demo users.
            # Disable their known demo passwords without deleting user/history records.
            for demo_username in ("Ishaan", "Meher"):
                demo_user = User.objects.filter(username=demo_username).first()
                if demo_user and demo_user.has_usable_password():
                    demo_user.set_unusable_password()
                    demo_user.save(update_fields=["password"])
        if not production:
            student, _ = User.objects.get_or_create(username="Ishaan")
            student.set_password("secret123")
            student.save()
            profile, _ = UserProfile.objects.get_or_create(user=student)
            profile.user_type = "student"
            profile.level = "postgraduate"
            profile.save()

            librarian, _ = User.objects.get_or_create(username="Meher")
            librarian.set_password("secret123")
            librarian.save()
            profile, _ = UserProfile.objects.get_or_create(user=librarian)
            profile.user_type = "librarian"
            profile.save()

        categories = (
            ["Quiet Zone"] * 15
            + ["Group Study"] * 14
            + ["Computer Lab"] * 13
            + ["Discussion Rooms"] * 12
        )
        zones = ["Reading Hall", "East Wing", "West Wing", "Mezzanine", "Annexe"]
        research = {11, 20, 31, 39, 45, 53}
        out_of_service = {11, 28, 41}
        seats = []

        for index, category in enumerate(categories, 1):
            prefix = {
                "Quiet Zone": "Q",
                "Group Study": "G",
                "Computer Lab": "C",
                "Discussion Rooms": "D",
            }[category]
            label = f"{prefix}-{index:02d}"
            defaults = {
                "zone": zones[(index - 1) % 5],
                "floor": (index - 1) % 4,
                "category": category,
                "capacity": 4 if category in ("Group Study", "Discussion Rooms") else 1,
                "facilities": "Power socket, Reading lamp, Whiteboard",
                "rating": Decimal("4.5"),
                "is_research": index in research,
                "is_out_of_service": index in out_of_service,
            }
            if librarian is not None:
                defaults["librarian"] = librarian

            if production:
                # Idempotent and non-destructive: existing seat settings/assignments survive deploys.
                seat, _ = Seat.objects.get_or_create(label=label, defaults=defaults)
            else:
                seat, _ = Seat.objects.update_or_create(label=label, defaults=defaults)
            seats.append(seat)

        if opts["with_history"]:
            Reservation.objects.all().delete()
            now = timezone.now()
            for index in range(6):
                starts = now - timedelta(minutes=35)
                Reservation.objects.create(
                    seat=seats[index], student=student, starts_at=starts,
                    ends_at=now + timedelta(minutes=50), checkin_code="A1B2",
                    checked_in_at=starts + timedelta(minutes=3), status="checked_in",
                    hours_booked=1, seat_label=seats[index].label, zone=seats[index].zone,
                )
            for index in range(6, 9):
                starts = now - timedelta(minutes=25)
                Reservation.objects.create(
                    seat=seats[index], student=student, starts_at=starts,
                    ends_at=now + timedelta(minutes=30), checkin_code="N0SH",
                    hours_booked=1, seat_label=seats[index].label, zone=seats[index].zone,
                )
            for index in range(9, 11):
                starts = now - timedelta(minutes=5)
                Reservation.objects.create(
                    seat=seats[index], student=student, starts_at=starts,
                    ends_at=now + timedelta(minutes=55), checkin_code="WAIT",
                    hours_booked=1, seat_label=seats[index].label, zone=seats[index].zone,
                )

        if production:
            self.stdout.write(self.style.SUCCESS("Production seat seed complete; existing records were preserved."))
        else:
            self.stdout.write(self.style.SUCCESS("Demo ready: Ishaan / Meher — password secret123"))
