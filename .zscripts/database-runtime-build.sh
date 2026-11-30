#!/bin/bash

set -euo pipefail

PROJECT_DIR="${PROJECT_DIR:-/home/z/my-project}"
BUILD_DIR="${BUILD_DIR:?BUILD_DIR is required}"
SOURCE_DB_DIR="$PROJECT_DIR/db"
SOURCE_DB_PATH="$SOURCE_DB_DIR/custom.db"
TARGET_DB_DIR="$BUILD_DIR/db"
TARGET_DB_PATH="$TARGET_DB_DIR/custom.db"

mkdir -p "$TARGET_DB_DIR"

if [ -f "$SOURCE_DB_PATH" ]; then
    echo "🗄️  复制 Preview 数据库到构建产物..."
    # Uplink 运行数据库（db/uplink.sqlite*）不打包：打包会在每次部署时覆盖
    # 线上运行数据（用户账号 / 工作区 / 客户端）。start.sh 固定指向同一路径，
    # 部署包不带该文件时保留线上已有数据库；全新容器则由应用按确定性 token
    # 方案自动重建，客户端连接不受影响。
    for item in "$SOURCE_DB_DIR"/*; do
        base="$(basename "$item")"
        case "$base" in
            uplink.sqlite|uplink.sqlite-wal|uplink.sqlite-shm)
                echo "  - 跳过 $base（Uplink 运行数据库不打包，保留线上数据）"
                ;;
            *)
                cp -a "$item" "$TARGET_DB_DIR/"
                ;;
        esac
    done
else
    echo "ℹ️  未找到 Preview 数据库 db/custom.db，将初始化空的生产数据库"
fi

echo "🗄️  同步构建产物中的数据库结构..."
(
    cd "$PROJECT_DIR"
    DATABASE_URL="file:$TARGET_DB_PATH" bun run db:push
)

if [ ! -f "$TARGET_DB_PATH" ]; then
    echo "❌ 数据库初始化命令执行成功，但未生成 $TARGET_DB_PATH"
    exit 1
fi

echo "✅ 构建产物数据库已准备完成"
ls -lah "$TARGET_DB_DIR"
