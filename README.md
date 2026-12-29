# Docker Mirror Monitor

实时监控多种容器镜像源的加速器状态，支持 Docker Hub、GHCR、Quay、MCR、K8s、GCR、Elastic、NVCR 等主流镜像仓库。

> **声明**：本项目由 AI 辅助生成，仅供学习和研究使用。

## 目录

- [功能特性](#功能特性)
- [快速开始](#快速开始)
  - [方式一：Docker 运行（推荐）](#方式一docker-运行推荐)
  - [方式二：直接运行](#方式二直接运行)
  - [方式三：从源码编译](#方式三从源码编译)
- [YAML 配置详解](#yaml-配置详解)
  - [完整配置示例](#完整配置示例)
  - [server 配置项详解](#server-配置项详解)
  - [groups 监控分组配置](#groups-监控分组配置)
  - [配置校验规则](#配置校验规则)
- [自定义 Logo 图标](#自定义-logo-图标)
- [配置热加载](#配置热加载)
- [Docker 镜像编译](#docker-镜像编译)
  - [环境要求](#环境要求)
  - [单架构镜像编译](#单架构镜像编译)
  - [多架构镜像编译](#多架构镜像编译)
  - [推送到不同仓库](#推送到不同仓库)
  - [编译可执行文件](#编译可执行文件)
  - [支持的架构](#支持的架构)
- [GitHub Actions CI/CD](#github-actions-cicd)
- [Nginx 反向代理配置](#nginx-反向代理配置)
- [API 接口](#api-接口)
- [目录结构](#目录结构)
- [License](#license)
- [免责声明](#免责声明)

## 功能特性

- **多分组监控**：支持 8 种容器镜像源分组，Tab 切换查看
- **实时状态推送**：WebSocket 实时推送监控状态（支持心跳保活）
- **智能健康检查**：内置自适应健康检查命令，自动识别端口和协议
- **灵活 Logo 配置**：支持 Font Awesome 图标、网络图片、本地图片及 Base64
- **配置生成器**：生成 Docker Hub 加速配置、其他仓库的 Docker 前缀拉取说明，以及 Podman/Containerd/Nerdctl 配置
- **自定义标签颜色**：通过 YAML 配置自定义 tag 显示颜色
- **响应时间监控**：显示延迟，超过阈值标记为缓慢（支持自定义阈值）
- **流量去敏化**：探测请求随机抖动，避免流量特征被识别
- **深色模式**：支持浅色/深色主题切换
- **代理支持**：支持 HTTP/HTTPS/SOCKS5 代理
- **自定义站点**：支持自定义 Logo、标题、描述、Favicon
- **顶部公告栏**：支持在 Header 显示推广链接或通知
- **页脚自定义**：支持 ICP 备案、版权信息、自定义链接、HTML 渲染
- **关于页面**：支持项目介绍、捐赠、广告、免责声明、自定义 HTML
- **配置热加载**：无需重启即可更新配置
- **安全加固**：防 Slowloris 攻击、目录列表泄露保护

## 快速开始

### 方式一：Docker 运行（推荐）

```bash
# 拉取镜像
docker pull moelin/docker-mirror-monitor:latest

# 运行（使用默认配置）
docker run -d -p 9080:9080 moelin/docker-mirror-monitor:latest

# 运行（使用自定义配置）
export DMM_API_TOKEN='replace-with-a-long-random-token'
docker run -d \
  -p 9080:9080 \
  -e DMM_API_TOKEN \
  -v $(pwd)/config.yaml:/app/data/config.yaml \
  -v $(pwd)/data:/app/data \
  moelin/docker-mirror-monitor:latest

# 使用 docker-compose
cat > docker-compose.yaml << 'EOF'
version: '3'
services:
  monitor:
    image: moelin/docker-mirror-monitor:latest
    ports:
      - "9080:9080"
    environment:
      - DMM_API_TOKEN
    volumes:
      # 挂载配置文件
      - ./config.yaml:/app/data/config.yaml
      # [新增] 挂载数据目录 (用于存放自定义 Logo 图片到 public/ 子目录)
      - ./data:/app/data
      # [可选] 如果启用 HTTPS，还需要挂载证书
      # - ./data/ca.crt:/app/data/ca.crt
      # - ./data/ca.key:/app/data/ca.key
    healthcheck:
      # 使用内置的智能健康检查命令
      # 它会自动读取配置文件中的端口和 TLS 设置
      test: ["CMD", "/app/docker-mirror-monitor", "healthcheck", "-config", "/app/data/config.yaml"]
      interval: 30s
      timeout: 10s   # 建议设置稍长，因为包含随机抖动
      retries: 3
      start_period: 5s
    restart: unless-stopped
EOF
docker-compose up -d
```

### 方式二：直接运行

```bash
# Linux (amd64 / x86_64)
./docker-mirror-monitor-linux-amd64 -config config.yaml

# Linux (arm64 / aarch64)
./docker-mirror-monitor-linux-arm64 -config config.yaml

# Linux (armv7 / 树莓派 3B 等)
./docker-mirror-monitor-linux-armv7 -config config.yaml

# Linux (ppc64le / IBM Power)
./docker-mirror-monitor-linux-ppc64le -config config.yaml

# Linux (s390x / IBM Z)
./docker-mirror-monitor-linux-s390x -config config.yaml

# Windows (amd64)
docker-mirror-monitor-windows-amd64.exe -config config.yaml

# macOS (Intel)
./docker-mirror-monitor-darwin-amd64 -config config.yaml

# macOS (Apple Silicon / M1/M2/M3)
./docker-mirror-monitor-darwin-arm64 -config config.yaml
```

### 方式三：从源码编译

```bash
# 克隆项目
git clone https://github.com/okxlin/docker-mirror-monitor
cd docker-mirror-monitor

# 编译当前平台
make build

# 编译所有平台
make build-all

# 运行
./docker-mirror-monitor -config config.yaml
```

---

## YAML 配置详解

配置文件 `config.yaml` 分为两大部分：`server`（服务器配置）和 `groups`（监控分组配置）。

### 完整配置示例

```yaml
server:
  listen: ":9080"              # 监听地址和端口
  debug: false                 # [新增] 调试模式：false=简洁日志，true=详细连接日志
  refresh_interval: 30s        # 全局刷新间隔
  slow_threshold: 3000         # 响应时间超过3000ms视为缓慢
  
  # 站点配置
  site:
    logo: "容器镜像监控"        # Header左侧Logo文字
    logo_icon: "fa-brands fa-docker"  # Logo图标（品牌图标使用 fa-brands）
    title: "容器镜像加速器监控"  # 页面主标题
    description: "实时监控多种容器镜像源的加速器状态"  # 页面描述
    browser_title: "容器镜像监控"  # 浏览器标签页标题
    favicon: ""                 # favicon图标URL
  
  # 顶部公告配置
  site_notice:                  # 原 header_ad 改为 site_notice
    enabled: false              # 是否启用
    text: "限时优惠！"          # 公告文字
    url: ""                     # 点击跳转链接
    icon: "fa-classic fa-solid fa-tag" # 实心图标使用 fa-classic fa-solid
    color: "#ff6b6b"            # 文字颜色
    bg_color: "rgba(255,107,107,0.1)"  # 背景颜色
  
  # 代理配置 (支持 HTTP/HTTPS/SOCKS5)
  proxy: ""                    # 留空则不使用代理
  
  # 页脚配置
  footer:
    text: "容器镜像监控系统"
    icp: ""
    icp_url: "https://beian.miit.gov.cn/"
    copyright: ""
    enable_html: false         # 是否启用HTML渲染
    links:
      - name: "GitHub"
        url: "https://github.com/xxx"
  
  # 标签颜色配置 (按顺序优先匹配，keyword不区分大小写)
  tag_colors:
    # 官方源
    - keyword: "官方"
      color: "#4f6ef7"
      bg_color: "rgba(79,110,247,0.15)"
    
    # CDN/服务商
    - keyword: "CloudFlare"
      color: "#f6821e"
      bg_color: "rgba(246,130,30,0.15)"
    - keyword: "Nginx"
      color: "#44a047"
      bg_color: "rgba(68,160,71,0.15)"
    - keyword: "EdgeOne"
      color: "#006eff"
      bg_color: "rgba(0,110,255,0.15)"
    
    # 云厂商
    - keyword: "阿里"
      color: "#ff9900"
      bg_color: "rgba(255,153,0,0.15)"
    - keyword: "腾讯"
      color: "#00a4ff"
      bg_color: "rgba(0,164,255,0.15)"
    - keyword: "Azure"
      color: "#0078d4"
      bg_color: "rgba(0,120,212,0.15)"
    - keyword: "Google"
      color: "#4285f4"
      bg_color: "rgba(66,133,244,0.15)"
    
    # 警告类标签
    - keyword: "需"
      color: "#ff5722"
      bg_color: "rgba(255,87,34,0.15)"
    - keyword: "限"
      color: "#ff5722"
      bg_color: "rgba(255,87,34,0.15)"

  # 关于页面配置
  about:
    enabled: true
    title: "关于本项目"
    # ...
    
    # 合作伙伴/推荐配置
    partners:
      enabled: false
      items:
        - title: "推荐服务"
          description: "优质云服务"
          url: "https://example.com"
          image: ""
          color: "#4f6ef7"

groups:
  # Docker Hub 镜像源
  - id: "dockerhub"                          # 分组唯一ID (必填)
    name: "Docker Hub"                        # 分组显示名称 (必填)
    description: "Docker官方镜像仓库加速器"    # 分组描述 (可选)
    official_url: "https://registry-1.docker.io"  # 官方源地址 (可选)
    targets:                                  # 监控目标列表 (必填，至少1个)
      - name: "Docker Hub"                    # 目标名称 (必填)
        url: "https://registry-1.docker.io/v2/"  # 检测URL (必填)
        method: "HEAD"                        # HTTP方法 (可选，默认HEAD)
        timeout: 5s                           # 超时时间 (可选，默认5s)
        tags: ["官方", "CloudFront"]          # 标签列表 (可选)

      - name: "阿里云镜像"
        url: "https://registry.cn-hangzhou.aliyuncs.com/v2/"
        tags: ["阿里云", "需配置"]
  
  # GHCR 镜像源
  - id: "ghcr"
    name: "GHCR"
    description: "GitHub Container Registry 镜像加速器"
    official_url: "https://ghcr.io"
    targets:
      - name: "GHCR 官方"
        url: "https://ghcr.io/v2/"
        tags: ["官方", "Azure"]
```

### server 配置项详解

| 配置项 | 类型 | 说明 | 默认值 | 示例 |
|--------|------|------|--------|------|
| `listen` | string | 监听地址和端口 | `:9080` | `":8080"`, `"127.0.0.1:9080"` |
| `debug` | bool | 调试模式：false=简洁日志，true=详细连接日志 | `false` | `true`, `false` |
| `refresh_interval` | duration | 探测刷新间隔 | `30s` | `"10s"`, `"1m"`, `"30s"` |
| `slow_threshold` | int | 响应缓慢阈值(毫秒) | `3000` | `2000`, `5000` |
| `proxy` | string | 代理服务器地址 | `""` | `"http://127.0.0.1:7890"` |

#### proxy 代理配置

支持三种代理协议：

```yaml
# HTTP/HTTPS 代理
proxy: "http://127.0.0.1:7890"

# SOCKS5 代理（无认证）
proxy: "socks5://127.0.0.1:1080"

# SOCKS5 代理（带认证）
proxy: "socks5://username:password@127.0.0.1:1080"
```

#### site 站点配置

| 配置项 | 类型 | 说明 | 默认值 |
|--------|------|------|--------|
| `logo` | string | Header左侧Logo文字 | `"容器镜像监控"` |
| `logo_icon` | string | Logo图标（Font Awesome） | `"fa-brands fa-docker"` |
| `title` | string | 页面主标题 | `"容器镜像加速器监控"` |
| `description` | string | 页面描述 | `"实时监控多种容器镜像源..."` |
| `browser_title` | string | 浏览器标签页标题 | `"容器镜像监控"` |
| `favicon` | string | Favicon图标URL | `""` |

```yaml
site:
  logo: "我的监控"
  logo_icon: "fa-classic fa-solid fa-server"
  title: "Docker镜像源监控"
  description: "自建镜像监控系统"
  browser_title: "镜像监控"
  favicon: "https://example.com/favicon.ico"
```

#### site_notice 顶部公告配置

| 配置项 | 类型 | 说明 | 默认值 |
|--------|------|------|--------|
| `enabled` | bool | 是否启用 | `false` |
| `text` | string | 公告文字 | `"站点公告"` |
| `url` | string | 点击跳转链接 | `""` |
| `icon` | string | Font Awesome图标 | `"fa-classic fa-solid fa-bullhorn"` |
| `color` | string | 文字颜色 | `"#ff6b6b"` |
| `bg_color` | string | 背景颜色 | `"rgba(255,107,107,0.1)"` |

```yaml
site_notice:
  enabled: true
  text: "🎉 限时优惠活动"
  url: "https://example.com/promo"
  icon: "fa-classic fa-solid fa-bullhorn"
  color: "#ff6b6b"
  bg_color: "rgba(255,107,107,0.12)"
```

#### footer 页脚配置

| 配置项 | 类型 | 说明 | 示例 |
|--------|------|------|------|
| `text` | string | 页脚标题 | `"容器镜像监控系统"` |
| `icp` | string | ICP备案号 | `"京ICP备12345678号"` |
| `icp_url` | string | ICP备案链接 | `"https://beian.miit.gov.cn/"` |
| `copyright` | string | 版权信息 | `"© 2024 Your Company"` |
| `enable_html` | bool | 是否启用HTML渲染 | `false` |
| `links` | list | 自定义链接 | 见下方示例 |

```yaml
footer:
  text: "容器镜像监控系统"
  icp: "京ICP备12345678号"
  icp_url: "https://beian.miit.gov.cn/"
  copyright: "© 2024 My Company"
  enable_html: true  # 启用后text和copyright支持HTML
  links:
    - name: "GitHub"
      url: "https://github.com/example/repo"
```

#### tag_colors 标签颜色配置

标签颜色按配置顺序优先匹配，keyword 不区分大小写。

| 配置项 | 类型 | 说明 | 是否必填 |
|--------|------|------|----------|
| `keyword` | string | 匹配关键词 | 必填 |
| `color` | string | 文字颜色(HEX) | 必填 |
| `bg_color` | string | 背景颜色(RGBA) | 可选 |

```yaml
tag_colors:
  # 精确匹配优先放前面
  - keyword: "CloudFlare"
    color: "#f6821e"
    bg_color: "rgba(246,130,30,0.15)"
  
  # 模糊匹配放后面
  - keyword: "阿里"           # 会匹配 "阿里云"、"阿里巴巴" 等
    color: "#ff9900"
    bg_color: "rgba(255,153,0,0.15)"
```

**内置颜色规则（可覆盖）：**
- 官方、CloudFlare、Nginx、EdgeOne
- 阿里、腾讯、Azure、Google、Oracle
- 1Panel、DaoCloud、Red Hat、NVIDIA、Elastic
- 需（需登录）、限（限速）等警告标签

#### config_templates 配置生成器模板

自定义配置生成器的标题和使用步骤说明，不配置则使用内置默认值。

Docker 的 `daemon.json` 镜像加速配置仅支持 Docker Hub（[官方说明](https://docs.docker.com/docker-hub/image-library/mirror/#gotcha)）。生成器根据分组的 `official_url` 识别 Docker Hub，兼容 `registry-1.docker.io`、`docker.io` 和 `index.docker.io`；GHCR、Quay 等其他仓库提供镜像前缀替换说明，请先确认镜像服务支持对应上游及认证要求。Podman、Containerd 和 Nerdctl 仍可生成其他仓库的配置。

官方源保留在监控和选择列表中并标记为参考，不参与推荐、全选在线或手动生成的加速配置。生成端点会去除末尾 `/v2` 和斜杠，保留主机、端口及路径前缀，并合并重复端点；监控探测 URL 和现有 YAML 配置字段无需修改。

可在本地运行 `node --test scripts/test-config-generator.cjs`，验证实际页面生成器的选择和输出行为。

#### about 关于页面配置

关于页面的详细配置选项，包括启用状态、标题、描述等。

#### partners 合作伙伴/推荐配置

| 配置项 | 类型 | 说明 |
|--------|------|------|
| `title` | string | 标题 |
| `description` | string | 描述 |
| `url` | string | 跳转链接 |
| `image` | string | 图片URL |
| `color` | string | 颜色值 |

```yaml
partners:
  enabled: true
  items:
    - title: "推荐服务"
      description: "优质云服务"
      url: "https://example.com"
      image: ""
      color: "#4f6ef7"
```

### groups 监控分组配置

| 配置项 | 类型 | 说明 | 是否必填 |
|--------|------|------|----------|
| `id` | string | 分组唯一ID | 必填 |
| `name` | string | 分组显示名称 | 必填 |
| `description` | string | 分组描述 | 可选 |
| `official_url` | string | 官方源地址 | 可选 |
| `targets` | list | 监控目标列表 | 必填 |

#### targets 监控目标配置

| 配置项 | 类型 | 说明 | 默认值 |
|--------|------|------|--------|
| `name` | string | 目标名称 | 必填 |
| `url` | string | 检测URL | 必填 |
| `method` | string | HTTP方法 | `HEAD` |
| `timeout` | duration | 超时时间 | `5s` |
| `tags` | list | 标签列表 | `[]` |

```yaml
groups:
  - id: "dockerhub"
    name: "Docker Hub"
    description: "Docker官方镜像仓库加速器"
    official_url: "https://registry-1.docker.io"
    targets:
      - name: "Docker Hub 官方"
        url: "https://registry-1.docker.io/v2/"
        method: "HEAD"        # 可选: GET, HEAD, OPTIONS
        timeout: 5s           # 支持: 1s, 500ms, 1m 等格式
        tags: ["官方", "CloudFront"]
      
      - name: "DaoCloud 镜像"
        url: "https://docker.m.daocloud.io/v2/"
        tags: ["DaoCloud", "阿里云", "限速"]
```

### 配置校验规则

配置加载时会进行以下校验：

1. **分组校验**
   - `id` 不能为空且不能重复
   - `name` 不能为空
   - `targets` 至少有一个目标

2. **目标校验**
   - `name` 不能为空且在同一分组内不能重复
   - `url` 不能为空且格式必须有效

3. **服务器配置校验**
   - `refresh_interval` 不能小于 1s
   - `tag_colors` 的 `keyword` 和 `color` 不能为空

---

## Docker 镜像编译

### 环境要求

- Go 1.27.5+
- Docker 20.10+
- Docker Buildx（多架构编译）

### 单架构镜像编译

```bash
# 使用 Makefile（推荐）
make docker

# 或直接使用 docker build
docker build -t docker-mirror-monitor:latest .

# 查看生成的镜像
docker images | grep docker-mirror-monitor
```

**Dockerfile 说明：**

```dockerfile
# 构建阶段 - 固定 Go 1.27.5 / Alpine 3.25 多架构镜像
FROM --platform=$BUILDPLATFORM golang:1.27.5-alpine3.25@sha256:8a75a689dd0c842764e6df05ff6d8a06fd2c2824f3668352f747bef28e6b39fa AS builder

# 运行阶段 - 固定 Alpine 3.25 多架构镜像
FROM alpine:3.25@sha256:deacde40308b959536d03736c06b3d40e090189155a25fe244ec5c606cf9dc2e
# 安装 ca-certificates（HTTPS支持）和 tzdata（时区支持）
# 默认时区设置为 Asia/Shanghai
```

### 多架构镜像编译

支持以下架构：
- `linux/amd64` - x86_64 服务器
- `linux/arm64` - ARM64 服务器/树莓派4
- `linux/arm/v7` - ARMv7 设备
- `linux/ppc64le` - PowerPC 64 LE
- `linux/s390x` - IBM Z 系列

#### 步骤一：配置 Docker Buildx

```bash
# 创建并使用新的 buildx 构建器
docker buildx create --use --name multi-builder

# 检查构建器状态
docker buildx inspect --bootstrap

# 查看支持的平台
docker buildx ls
```

#### 步骤二：构建多架构镜像

```bash
# 方式一：使用 Makefile（构建并推送到仓库）
make docker-multi

# 方式二：手动构建并推送
docker buildx build \
  --platform linux/amd64,linux/arm64,linux/arm/v7,linux/ppc64le,linux/s390x \
  -t your-registry/container-mirror-monitor:latest \
  -t your-registry/container-mirror-monitor:v1.1.5 \
  --push .

# 方式三：仅构建 amd64 并加载到本地
docker buildx build \
  --platform linux/amd64 \
  -t container-mirror-monitor:latest \
  --load .
```

#### 步骤三：验证多架构镜像

```bash
# 查看镜像支持的架构
docker buildx imagetools inspect your-registry/container-mirror-monitor:latest

# 输出示例：
# Name: your-registry/container-mirror-monitor:latest
# MediaType: application/vnd.docker.distribution.manifest.list.v2+json
# Manifests:
#   - Platform: linux/amd64
#   - Platform: linux/arm64
#   - Platform: linux/arm/v7
```

### 推送到不同仓库

```bash
# 推送到 Docker Hub
docker buildx build --platform linux/amd64,linux/arm64 \
  -t username/container-mirror-monitor:latest \
  --push .

# 推送到阿里云容器镜像服务
docker buildx build --platform linux/amd64,linux/arm64 \
  -t registry.cn-hangzhou.aliyuncs.com/namespace/container-mirror-monitor:latest \
  --push .

# 推送到 GitHub Container Registry
docker buildx build --platform linux/amd64,linux/arm64 \
  -t ghcr.io/username/container-mirror-monitor:latest \
  --push .
```

### 编译可执行文件

```bash
# 编译当前平台
make build

# 查看版本与构建时间
./docker-mirror-monitor version

# 编译所有平台（输出到 dist/ 目录）
make build-all

# 需要显式指定版本时可覆盖自动推导值
make build VERSION=v1.1.5

# 手动编译指定平台
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -ldflags="-s -w" -o docker-mirror-monitor main.go
CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build -ldflags="-s -w" -o docker-mirror-monitor main.go
CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -ldflags="-s -w" -o docker-mirror-monitor.exe main.go
CGO_ENABLED=0 GOOS=darwin GOARCH=amd64 go build -ldflags="-s -w" -o docker-mirror-monitor main.go
CGO_ENABLED=0 GOOS=darwin GOARCH=arm64 go build -ldflags="-s -w" -o docker-mirror-monitor main.go
```

### 支持的架构

| 架构 | Docker Platform | 可执行文件 | 适用场景 |
|------|-----------------|------------|----------|
| x86_64 | linux/amd64 | docker-mirror-monitor-linux-amd64 | 大多数服务器/VPS |
| ARM64 | linux/arm64 | docker-mirror-monitor-linux-arm64 | ARM服务器/树莓派4/M1 Mac |
| ARMv7 | linux/arm/v7 | docker-mirror-monitor-linux-armv7 | 树莓派3/旧ARM设备 |
| PowerPC 64 LE | linux/ppc64le | docker-mirror-monitor-linux-ppc64le | IBM Power 服务器 |
| IBM Z | linux/s390x | docker-mirror-monitor-linux-s390x | IBM Z 大型机 |
| Windows x64 | - | docker-mirror-monitor-windows-amd64.exe | Windows 服务器 |
| macOS Intel | - | docker-mirror-monitor-darwin-amd64 | Intel Mac |
| macOS Apple Silicon | - | docker-mirror-monitor-darwin-arm64 | M1/M2/M3 Mac |

---

## GitHub Actions CI/CD

项目提供三个 GitHub Actions workflow，实现自动化检查、构建和发布。

### Workflow 文件

```
.github/workflows/
├── ci.yml                  # PR 与 main 分支的质量、安全检查
├── build-docker-image.yml  # 发布、定时或手动构建并推送 Docker 镜像
└── release-binaries.yml    # 发布版本时编译二进制文件并创建 Release
```

### build-docker-image.yml - 构建 Docker 镜像

**触发条件：**
- 推送以 `v` 开头的 Tag（如 `v1.0.0`）
- 每周一定时重建 `latest`，纳入基础镜像的软件包安全更新
- 手动触发（workflow_dispatch）

**执行内容：**
1. **安全扫描** - 先构建 amd64 镜像并通过 Trivy 漏洞门禁
2. **构建 Docker 镜像** - 支持多架构（linux/amd64, linux/arm64, linux/arm/v7, linux/ppc64le, linux/s390x）
3. **推送镜像** - 同步推送到 GitHub Container Registry (GHCR) 和 Docker Hub

### ci.yml - 代码质量与安全检查

**触发条件：**
- 向 `main` 提交 Pull Request
- 推送到 `main`

**执行内容：**
1. **Go 质量检查** - race test、vet、govulncheck
2. **仓库安全扫描** - Trivy 文件系统、配置和敏感信息扫描

### release-binaries.yml - 编译二进制文件

**触发条件：**
- 推送以 `v` 开头的 Tag（如 `v1.0.0`）

**执行内容：**
1. **编译二进制文件** - 8 个平台，生成 SHA256 校验文件
2. **创建 GitHub Release** - 自动生成 Release Notes，上传所有二进制文件

### 发布新版本

```bash
# 1. 确保代码已提交并推送
git add .
git commit -m "release: v1.0.0"
git push origin main

# 2. 创建并推送版本标签
git tag v1.0.0
git push origin v1.0.0

# 3. GitHub Actions 自动执行：
#    - 编译 8 个平台的二进制文件
#    - 创建 GitHub Release 并上传文件
#    - 构建一次并逐架构执行 Trivy 扫描，全部通过后按已验证摘要发布到 GHCR 和 Docker Hub
```

默认分支还会在每周一 03:17 UTC 重新构建并扫描 `latest` 镜像，以纳入 Alpine 软件包安全更新。Dependabot 每周检查 Go 模块、Docker 基础镜像 digest 和 GitHub Actions；依赖更新仍需通过 CI 后再合并。

### 生成的产物

**二进制文件（GitHub Release）：**

| 文件名 | 平台 |
|--------|------|
| `docker-mirror-monitor-<version>-linux-amd64` | Linux x86_64 |
| `docker-mirror-monitor-<version>-linux-arm64` | Linux ARM64 |
| `docker-mirror-monitor-<version>-linux-armv7` | Linux ARMv7 |
| `docker-mirror-monitor-<version>-linux-ppc64le` | Linux PowerPC 64 LE |
| `docker-mirror-monitor-<version>-linux-s390x` | Linux IBM Z |
| `docker-mirror-monitor-<version>-windows-amd64.exe` | Windows x64 |
| `docker-mirror-monitor-<version>-darwin-amd64` | macOS Intel |
| `docker-mirror-monitor-<version>-darwin-arm64` | macOS Apple Silicon |

每个文件附带 `.sha256` 校验文件。

**Docker 镜像（GHCR）：**

```bash
# 拉取最新版本
docker pull ghcr.io/okxlin/docker-mirror-monitor:latest

# 拉取指定版本
docker pull ghcr.io/okxlin/docker-mirror-monitor:v1.1.5

# 支持架构：linux/amd64, linux/arm64, linux/arm/v7, linux/ppc64le, linux/s390x
```

### 自定义 Docker 镜像仓库

如需推送到其他仓库（如阿里云），修改 `.github/workflows/build-docker-image.yml`：

```yaml
# 添加额外的镜像仓库
- name: Docker meta
  id: meta
  uses: docker/metadata-action@dc802804100637a589fabce1cb79ff13a1411302 # v6.2.0
  with:
    images: |
      ghcr.io/${{ github.repository }}
      docker.io/your-username/container-mirror-monitor        # Docker Hub
      registry.cn-hangzhou.aliyuncs.com/namespace/app         # 阿里云

# 添加对应的登录步骤
- name: Login to Docker Hub
  uses: docker/login-action@8aa5831fb8d48d8f76594c7ddde61ae58019f550 # v4.8.0
  with:
    username: ${{ secrets.DOCKERHUB_USERNAME }}
    password: ${{ secrets.DOCKERHUB_PASSWORD }}

- name: Login to Aliyun
  uses: docker/login-action@8aa5831fb8d48d8f76594c7ddde61ae58019f550 # v4.8.0
  with:
    registry: registry.cn-hangzhou.aliyuncs.com
    username: ${{ secrets.ALIYUN_USERNAME }}
    password: ${{ secrets.ALIYUN_PASSWORD }}
```

**需要配置的 Secrets：**

| Secret 名称 | 说明 |
|-------------|------|
| `GITHUB_TOKEN` | 自动提供，无需配置 |
| `DOCKERHUB_USERNAME` | Docker Hub 用户名 |
| `DOCKERHUB_PASSWORD` | Docker Hub Access Token |
| `ALIYUN_USERNAME` | 阿里云容器镜像服务用户名（可选）|
| `ALIYUN_PASSWORD` | 阿里云容器镜像服务密码（可选）|

### 版本标签规范

| 标签格式 | 说明 | 示例 |
|----------|------|------|
| `v*.*.*` | 正式版本 | `v1.0.0`, `v2.1.3` |
| `v*.*.*-rc*` | 候选版本 | `v1.0.0-rc1` |
| `v*.*.*-beta*` | 测试版本 | `v1.0.0-beta1` |
| `v*.*.*-alpha*` | 预览版本 | `v1.0.0-alpha1` |

带 `-rc`、`-beta`、`-alpha` 后缀的版本会自动标记为 Pre-release。

---

## Nginx 反向代理配置

如果需要通过 Nginx 反向代理访问服务，以下是推荐配置：

### 基础配置

```nginx
server {
    listen 80;
    server_name mirror.example.com;

    location / {
        proxy_pass http://127.0.0.1:9080;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # WebSocket 支持（重要！实时状态推送需要）
    location /ws {
        proxy_pass http://127.0.0.1:9080;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_read_timeout 86400;  # WebSocket 长连接超时
    }
}
```

### HTTPS 配置（推荐）

```nginx
server {
    listen 80;
    server_name mirror.example.com;
    return 301 https://$server_name$request_uri;
}

server {
    listen 443 ssl http2;
    server_name mirror.example.com;

    ssl_certificate /path/to/cert.pem;
    ssl_certificate_key /path/to/key.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256;
    ssl_prefer_server_ciphers off;

    location / {
        proxy_pass http://127.0.0.1:9080;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /ws {
        proxy_pass http://127.0.0.1:9080;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_read_timeout 86400;
    }
}
```

### 配置说明

| 配置项 | 说明 |
|--------|------|
| `proxy_http_version 1.1` | WebSocket 需要 HTTP/1.1 |
| `Upgrade` / `Connection` | WebSocket 握手必需的头部 |
| `proxy_read_timeout 86400` | 保持 WebSocket 长连接（24小时） |
| `X-Forwarded-Proto` | 传递原始协议（http/https） |

---

## API 接口

| 路径 | 方法 | 说明 |
|------|------|------|
| `/` | GET | Web 界面 |
| `/ws` | WebSocket | 实时状态推送 |
| `/api/status` | GET | JSON 状态接口 |
| `/api/reload` | POST | 热加载配置文件 |
| `/healthz` | GET | 健康检查 |

## 自定义 Logo 图标

在 `config.yaml` 的 `site.logo_icon` 字段中，支持以下 4 种格式：

1.  **Font Awesome 图标**（推荐）：
    ```yaml
    logo_icon: "fa-brands fa-docker"          # 品牌图标
    logo_icon: "fa-classic fa-solid fa-server" # 实心图标
    ```

> **注意**：本项目使用 Font Awesome 7，请添加正确的图标族和样式类：
> * **品牌图标** (GitHub, Docker, 微信)：使用 **`fa-brands`** (如 `fa-brands fa-weixin`)
> * **常规图标** (Home, Server, Link)：使用 **`fa-classic fa-solid`** (如 `fa-classic fa-solid fa-link`)

2.  **网络图片**：
    ```yaml
    logo_icon: "https://example.com/my-logo.png"
    ```

3.  **本地图片**（需挂载）：

    将图片放入宿主机的 `data/public/` 目录下，并确保 Docker 挂载了 `/app/data` 目录。
    配置示例：
    ```yaml
    logo_icon: "/custom/logo.png"
    ```
    > **注意**：程序只开放容器内 `/app/data/public/` 目录的访问权限。

4.  **Base64 图片**：
    ```yaml
    logo_icon: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA..."
    ```

## 配置热加载

修改 `config.yaml` 后，可调用 API 热加载。默认令牌为空，此时接口禁用；建议通过 `DMM_API_TOKEN` 环境变量设置令牌，避免把凭据提交到配置文件。

```bash
# 仅接受 Bearer Header，不接受 URL 查询参数中的令牌
curl -X POST \
  -H "Authorization: Bearer ${DMM_API_TOKEN}" \
  http://localhost:9080/api/reload

# 成功响应
{"success":true,"message":"配置重载成功，正在重新探测"}

# 配置校验失败响应
{"success":false,"error":"配置校验失败: 分组 'xxx' 目标 'yyy': url 不能为空"}

```

## 目录结构

```
.
├── .github/
│   └── workflows/
│       ├── build-docker-image.yml # 构建 Docker 镜像并推送
│       └── release-binaries.yml   # 发布二进制文件到 Release
├── main.go               # 主程序（单文件，包含前端和后端）
├── config.yaml           # 配置文件
├── go.mod                # Go 依赖定义
├── go.sum                # Go 依赖校验
├── Dockerfile            # Docker 多阶段构建文件
├── Makefile              # 构建脚本
├── README.md             # 说明文档
└── data/                 # (可选) 数据目录，用于存放静态资源
    └── public/           # (可选) 存放自定义 Logo 图片的目录
```
## 参考致谢

本项目在开发过程中参考了以下优秀项目与站点，特此致谢：

- **[status.anye.xyz](https://status.anye.xyz/)**: 提供了优秀的界面设计参考
- **[mcwlgzs/docker-mirror-monitor](https://github.com/mcwlgzs/docker-mirror-monitor)**: Docker 镜像加速服务监控

## License

MIT License

## 免责声明

- 本项目由 AI 辅助生成，仅供学习和研究使用，不提供任何形式的担保。
- 镜像源的可用性和安全性由各镜像源提供方负责，使用前请自行评估风险。
- 本项目不对因使用镜像源而导致的任何损失承担责任。
