---
name: uninstall
description: 이카운트 결재 조회 플러그인을 제거하기 전에 비밀번호와 데이터를 지우는 방법을 안내한다.
disable-model-invocation: true
---

# 이카운트 결재 조회 제거 안내

되돌릴 수 없는 삭제이므로 사용자가 맥의 터미널 앱에서 직접 실행해야 한다. 아래 명령을 대신 실행하지 말고 순서대로 보여 준다.

1. 키체인의 비밀번호, 설정, 조회 결과, 로그인 세션을 지운다.

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/ecount.mjs" uninstall --data "${CLAUDE_PLUGIN_DATA}"
```

2. 플러그인을 제거한다.

```bash
claude plugin uninstall ecount-approval@han-plugins
```

1번을 건너뛰면 비밀번호가 키체인에 남는다고 알린다. Playwright 브라우저는 다른 도구와 함께 쓰므로 지우지 않는다.
