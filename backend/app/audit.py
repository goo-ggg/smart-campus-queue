from .models import AuditLog


def audit(db, actor, action: str, entity: str, entity_id=None, detail: str | None = None, ip: str | None = None):
    """سجل تدقيق لكل عملية حساسة (من فعل ماذا ومتى)."""
    db.add(AuditLog(actor_id=actor.id if actor else None, action=action, entity=entity,
                    entity_id=None if entity_id is None else str(entity_id),
                    detail=(detail or "")[:500] or None, ip=ip))
