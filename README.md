# claude-plugins

개인용 Claude Code 플러그인 모음입니다. 이카운트와 무관한 비공식 도구입니다.

| 플러그인 | 용도 | 환경 | 맥에 남기는 것 |
|---|---|---|---|
| [ecount-approval](plugins/ecount-approval) | 이카운트 전자결재 목록 조회 | macOS | 키체인 항목 `ecount-approval` |

## 설치

```bash
claude plugin marketplace add <GitHub 계정>/claude-plugins
claude plugin install ecount-approval@han-plugins
```

## 업데이트

```bash
claude plugin marketplace update han-plugins
claude plugin update ecount-approval@han-plugins
```

## 저장소 규칙

- 공개 저장소입니다. 회사코드, 아이디, 비밀번호, 로그인 세션, 조회 결과, 결재 화면 캡처를 커밋하지 않습니다.
- 배포할 때 `plugin.json`의 `version`을 올리고 플러그인 README의 변경 이력에 적습니다. 버전을 올리지 않으면 업데이트되지 않습니다.
- 키체인을 다루는 코드는 변경 내용을 직접 검토한 뒤 반영합니다.
