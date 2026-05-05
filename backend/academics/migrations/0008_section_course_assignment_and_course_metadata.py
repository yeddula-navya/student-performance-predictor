from django.db import migrations, models
import django.db.models.deletion


def backfill_course_metadata(apps, schema_editor):
    Course = apps.get_model("academics", "Course")
    seen_ids = set()
    for course in Course.objects.all():
        if not course.course_id:
            base = course.code
            candidate = base
            suffix = 1
            while candidate in seen_ids:
                suffix += 1
                candidate = f"{base}-{suffix}"
            course.course_id = candidate
        seen_ids.add(course.course_id)
        if course.course_category == "NON_CREDIT":
            course.credit_mode = "NON_CREDIT"
            course.credits = 0
        else:
            course.credit_mode = "CREDIT"
            if not course.credits:
                course.credits = 3
        course.save(update_fields=["course_id", "credit_mode", "credits"])


class Migration(migrations.Migration):

    dependencies = [
        ("academics", "0007_studentprofile_address_studentprofile_admission_type_and_more"),
        ("accounts", "0008_alter_user_designation"),
    ]

    operations = [
        migrations.AddField(
            model_name="course",
            name="course_id",
            field=models.CharField(blank=True, max_length=30, null=True),
        ),
        migrations.AddField(
            model_name="course",
            name="credit_mode",
            field=models.CharField(choices=[("CREDIT", "Credit"), ("NON_CREDIT", "Non-credit")], default="CREDIT", max_length=12),
        ),
        migrations.AddField(
            model_name="section",
            name="lab_course_limit",
            field=models.PositiveSmallIntegerField(default=0),
        ),
        migrations.AddField(
            model_name="section",
            name="open_elective_limit",
            field=models.PositiveSmallIntegerField(default=0),
        ),
        migrations.AddField(
            model_name="section",
            name="theory_course_limit",
            field=models.PositiveSmallIntegerField(default=0),
        ),
        migrations.CreateModel(
            name="SectionCourseAssignment",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("assigned_by", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="section_course_assignments", to="accounts.user")),
                ("course", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="section_assignments", to="academics.course")),
                ("section", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="course_assignments", to="academics.section")),
            ],
            options={
                "ordering": ["section_id", "course__code"],
                "unique_together": {("section", "course")},
            },
        ),
        migrations.RunPython(backfill_course_metadata, migrations.RunPython.noop),
        migrations.AlterField(
            model_name="course",
            name="course_id",
            field=models.CharField(blank=True, max_length=30, unique=True),
        ),
    ]
