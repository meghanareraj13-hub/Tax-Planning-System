def create_app(config_class=None):
    from flask import Flask
    from flask_cors import CORS
    from config.settings import Config
    from app.models import db
    from app.routes import api_bp

    app = Flask(__name__)
    app.config.from_object(config_class or Config)
    CORS(app, origins=app.config["CORS_ORIGINS"], supports_credentials=False)
    db.init_app(app)
    app.register_blueprint(api_bp)

    with app.app_context():
        db.create_all()

    return app
