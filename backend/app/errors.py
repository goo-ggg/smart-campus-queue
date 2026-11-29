class AppError(Exception):
    """خطأ منطقي يرجع للمستخدم برسالة عربية."""

    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message
