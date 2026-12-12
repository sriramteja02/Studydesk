from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand

from library.models import UserProfile

User = get_user_model()


class Command(BaseCommand):
    help = "Create (or reset) a login account. Example: manage.py create_account Meher --password 'S3cret!pass' --role librarian"

    def add_arguments(self, parser):
        parser.add_argument("username")
        parser.add_argument("--password", required=True)
        parser.add_argument("--role", choices=["student", "librarian"], default="student")
        parser.add_argument("--level", choices=["undergraduate", "postgraduate"], default="undergraduate")

    def handle(self, *a, **o):
        user, created = User.objects.get_or_create(username=o["username"])
        user.set_password(o["password"])
        user.is_active = True
        user.save()
        profile, _ = UserProfile.objects.get_or_create(user=user)
        profile.user_type = o["role"]
        profile.level = o["level"]
        profile.save()
        self.stdout.write(self.style.SUCCESS(f"{'Created' if created else 'Updated'} {o['role']} '{user.username}'."))
