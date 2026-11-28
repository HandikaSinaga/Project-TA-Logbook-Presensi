import db from "../../database/db.js";

const NotificationModel = (DataTypes) => {
    const Notification = db.define(
        "notifications",
        {
            id: {
                type: DataTypes.INTEGER,
                primaryKey: true,
                autoIncrement: true,
                allowNull: false,
            },
            user_id: {
                type: DataTypes.INTEGER,
                allowNull: false,
            },
            actor_id: {
                type: DataTypes.INTEGER,
                allowNull: true,
            },
            type: {
                type: DataTypes.STRING(50),
                allowNull: false,
            },
            severity: {
                type: DataTypes.ENUM("info", "success", "warning", "danger"),
                allowNull: false,
                defaultValue: "info",
            },
            title: {
                type: DataTypes.STRING(160),
                allowNull: false,
            },
            message: {
                type: DataTypes.TEXT,
                allowNull: false,
            },
            link: {
                type: DataTypes.STRING(255),
                allowNull: true,
            },
            is_read: {
                type: DataTypes.BOOLEAN,
                allowNull: false,
                defaultValue: false,
            },
            read_at: {
                type: DataTypes.DATE,
                allowNull: true,
            },
            metadata: {
                type: DataTypes.JSON,
                allowNull: true,
            },
        },
        {
            timestamps: true,
            createdAt: "created_at",
            updatedAt: "updated_at",
            tableName: "notifications",
            indexes: [
                {
                    name: "idx_notifications_user_read_created",
                    fields: ["user_id", "is_read", "created_at"],
                },
            ],
        },
    );

    return Notification;
};

export default NotificationModel;
