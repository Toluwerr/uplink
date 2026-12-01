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
    echo "ℹ️  未找到 Preview 数据库 db/custom.db（沙盒回收后 gitignore 文件会丢失），在构建产物中初始化新数据库"
    # db/custom.db 被 .gitignore 忽略，沙盒回收后源文件可能不存在。start.sh 在
    # 生产环境硬性要求部署包内存在 db/custom.db（否则启动终止），所以这里必须
    # 在构建产物中生成一个。initialize-db.mjs 读取 UPLINK_DB_PATH（不读
    # DATABASE_URL），显式传入目标路径（进程环境变量优先级高于 bun 的 .env
    # 自动加载，且 node 子进程不加载 .env）。
    (
        cd "$PROJECT_DIR"
        UPLINK_DB_PATH="$TARGET_DB_PATH" DATABASE_URL="file:$TARGET_DB_PATH" bun run db:push
    ) || echo "⚠️  db:push 初始化失败，稍后尝试自愈创建空数据库"
fi

# 自愈：以上任何路径都未生成目标数据库时，直接创建一个空的合法 SQLite 文件。
# 部署包必须包含 db/custom.db（start.sh 启动门槛），但 Uplink 应用本身只使用
# UPLINK_DB_PATH 指向的 uplink.sqlite，不读取 custom.db，因此空库即可通过启动。
if [ ! -f "$TARGET_DB_PATH" ]; then
    echo "⚠️  构建产物缺少 $TARGET_DB_PATH，自愈创建空 SQLite 数据库..."
    if ! node -e "new (require('node:sqlite').DatabaseSync)(process.argv[1]).close()" "$TARGET_DB_PATH"; then
        echo "❌ 无法创建 $TARGET_DB_PATH"
        exit 1
    fi
fi

echo "✅ 构建产物数据库已准备完成"
ls -lah "$TARGET_DB_DIR"
