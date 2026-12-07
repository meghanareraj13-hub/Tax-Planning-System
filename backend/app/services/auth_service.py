import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from functools import wraps
from flask import g, jsonify, request
from werkzeug.security import check_password_hash, generate_password_hash
from app.models import SessionToken, User, db


def hash_password(password: str) -> str:
    return generate_password_hash(password, method="scrypt")


def verify_password(password: str, password_hash: str) -> bool:
    return check_password_hash(password_hash, password)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_session(user_id: int, days: int = 7) -> str:
    raw_token = secrets.token_hex(32)
    expires_at = datetime.now(timezone.utc) + timedelta(days=days)
    session = SessionToken(user_id=user_id, token_hash=hash_token(raw_token), expires_at=expires_at)
    db.session.add(session)
    db.session.commit()
    return raw_token


def require_auth(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        auth_header = request.headers.get("Authorization", "")
        if not auth_header.startswith("Bearer "):
            return jsonify({"error": "Authentication required."}), 401
        raw_token = auth_header[7:].strip()
        if not raw_token:
            return jsonify({"error": "Authentication required."}), 401

        session = SessionToken.query.filter_by(token_hash=hash_token(raw_token)).first()
        if not session:
            return jsonify({"error": "Invalid or signed-out session."}), 401
        expires_at = session.expires_at
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        if expires_at < datetime.now(timezone.utc):
            db.session.delete(session)
            db.session.commit()
            return jsonify({"error": "Session expired."}), 401

        user = db.session.get(User, session.user_id)
        if not user:
            return jsonify({"error": "User not found."}), 401

        g.current_user = user
        g.current_token_hash = session.token_hash
        return fn(*args, **kwargs)

    return wrapper
