# claude-plugins

Claude Code 플러그인 모음이며 **공개 저장소**다. 요구사항은 `docs/ecount-approval-requirements.md`를 따른다. `HANDOFF.md`가 있으면 현재 상태와 남은 일을 먼저 읽는다.

## 규칙

- 회사명, 회사코드, 아이디, 비밀번호, 로그인 세션, 조회 결과, 결재 화면의 내용이나 캡처를 파일, 커밋 메시지, 이슈에 쓰지 않는다. 시험에는 가짜 데이터만 쓴다.
- Claude는 키체인을 조회하지 않고(`security ... -w` 포함) 비밀번호를 묻거나 입력하지 않는다. `setup`과 `uninstall`은 사용자가 터미널에서 직접 실행한다.
- 이카운트 페이지에서 스크립트가 누르는 버튼은 로그인 하나다. 결재 상태나 근태를 바꾸는 동작을 추가하지 않는다.
- 로그인 주소와 `security` 경로를 환경 변수나 인자로 바꿀 수 있게 만들지 않는다. 비밀번호를 다른 곳으로 보내는 통로가 된다.
- 키체인을 다루는 코드를 바꾸면 커밋 전에 사용자에게 diff 검토를 요청한다.
- 동작을 바꾸면 요구사항 문서도 고친다. 배포할 때는 `plugin.json`과 `package.json`의 버전을 함께 올리고 플러그인 README의 변경 이력에 적는다.

## 확인

```bash
node --check plugins/ecount-approval/scripts/ecount.mjs
claude plugin validate .
claude plugin validate plugins/ecount-approval
```

`fetch`는 실패해도 종료 코드 0과 JSON 하나를 출력해야 한다. 0이 아니면 스킬 자체가 열리지 않는다. 스킬 명령 제한이 2분이므로 `LIMIT_MS`는 그보다 짧게 둔다.
