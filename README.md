# KDT·OMF 웹 전환 소스

기존 Windows 사내 업무 프로그램을 웹으로 전환하며 작성한 실제 소스 중 공개 검토 범위에 해당하는 파일을 모았습니다. 업무 탭과 표 조작, 근태·정정 처리, 출력, 수주 화면, 배포 패키징의 구현을 확인할 수 있습니다.

## 주요 구현

| 작업 | 확인할 소스 |
| --- | --- |
| 여러 업무 창을 이름 있는 탭으로 열고 전환 | [탭 상태와 화면 이동](j112-web/window-model.mjs), [메뉴 구성](j112-web/navigation-model.mjs) |
| 기존 업무 단축키와 표 조작을 웹에 연결 | [단축키 처리](j112-web/native-sheet-keys.mjs), [표 붙여넣기](j112-web/grid-paste.mjs) |
| 근태 처리 결과와 정정 요청 안내 | [결과 팝업](j112-web/attendance-operation-result.mjs), [정정 입력 검사](j112-web/correction-fields.mjs), [담당자 알림 UI](j112-web/workflow-alerts.mjs) |
| 인쇄 미리보기와 Excel 출력 | [인쇄 배치](j112-web/native-print-renderer.mjs), [미리보기에서 Excel 양식 구성](j112-web/attendance-preview-excel.mjs), [Excel 내보내기](j112-web/grid-form-export.mjs) |
| 수주 등록·납기 변경과 상태 표시 | [수주관리 A-100](connection-proof/omf-a100-web/a100.mjs), [수주현황 A-110](connection-proof/omf-a110-web/a110.mjs) |
| 승인한 파일의 배포 패키지 생성 및 무결성 확인 | [PowerShell 패키징](deployment/pipeline/New-KdtRelease.ps1) |

## 검증

Node.js 24에서 다음 명령으로 업무 탭, 메뉴, 단축키, 표 붙여넣기의 기존 테스트를 실행할 수 있습니다.

```sh
node --test
```

[파일별 SHA-256](SOURCE_SHA256.txt)으로 공개 소스의 바이트 단위 일치 여부를 확인할 수 있습니다. 업무 화면과 Excel 출력의 전체 실행에는 원 프로젝트의 웹 서버, 화면 구성 및 라이브러리가 필요합니다. 운영 DB 연결 정보, 회사 내부 주소, 직원 자료는 이 공개 범위에서 제외했습니다.
