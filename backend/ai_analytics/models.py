from django.db import models


class AIAnalysis(models.Model):
	student_id = models.IntegerField(db_index=True)
	semester = models.IntegerField(db_index=True)
	role = models.CharField(max_length=20)
	result = models.JSONField()
	created_at = models.DateTimeField(auto_now_add=True)

	class Meta:
		ordering = ["-created_at", "-id"]

	def __str__(self) -> str:
		return f"AIAnalysis(student_id={self.student_id}, semester={self.semester}, role={self.role})"
