# Generated migration: add publish fields to AcademicRecord
from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion

class Migration(migrations.Migration):

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ('academics', '0010_add_semester_to_sectionassignment'),
    ]

    operations = [
        migrations.AddField(
            model_name='academicrecord',
            name='is_published',
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name='academicrecord',
            name='published_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='academicrecord',
            name='published_by',
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='published_academic_records', to=settings.AUTH_USER_MODEL),
        ),
    ]
