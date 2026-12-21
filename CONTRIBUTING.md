# 参与开发

1. 阅读[开发指南](docs/development.md)，从 main 新建分支。每个变更集中解决一个问题。
2. 安装 [Gitleaks](https://github.com/gitleaks/gitleaks)，在克隆根目录执行 `git config core.hooksPath .githooks`。提交时检查暂存内容，扫描结果只显示脱敏信息。
3. 修改后运行相关检查。在提交前用 `git diff --cached --stat` 核对文件清单，确认没有账号信息、客户资料、上传文件、演示工程和构建产物。
4. 在拉取请求中说明用户可见的变化、验证步骤、已知限制及新增代码或素材的授权来源。

发现疑似凭据时停止提交，参见[安全说明](SECURITY.md)。
