# Ubuntu 전용 수집기 전환

Python 3.10~3.13과 systemd를 사용하는 Ubuntu의 ubuntu 계정용이다. 공개 저장소용 self-hosted runner를 등록하지 않는다. 거래 키, 주문, 웹 서비스 설정을 사용하지 않는다.

## 준비

1. main의 가장 최근 성공한 surge-validation-state ZIP의 SHA-256을 Actions 메타데이터와 비교한다. 별도 디렉터리에 압축을 풀고 SQLite quick_check와 기존 보고서 재생 결과를 확인한다.
2. 저장소에서 다음 명령으로 비공개 설치 패키지를 만든다. 기존 DB, 로그, 패키지는 커밋하지 않는다.

```sh
python3 surge/ops/build.py /path/to/signals.sqlite /tmp/PulseSurge.pyz
```

3. 패키지를 SFTP로 ubuntu 홈에 복사하고 아래 명령을 실행한다. 비밀번호 없는 sudo로 서비스와 타이머를 설치한다. venv가 없을 때만 배포판의 python3-venv 설치를 시도한다. Python 패키지는 전용 가상 환경에 설치한다.

```sh
nohup python3 -u ~/PulseSurge.pyz > ~/pulse-install.log 2>&1 </dev/null &
tail -f ~/pulse-install.log
```

## 전환 기준과 운영

- 테스트, BTCUSDT 5개 주기와 OI 조회, 전체 수집, 새 시각과 가격 기록, 900초 이내 시차, 보고서 생성에 성공해야 타이머를 켠다. HTTP 451이면 중단한다. 일부 종목의 실패 수는 VERIFIED 줄의 errors를 확인한다. 실패한 관측은 정상 신호로 간주하지 않는다.
- PULSE READY와 다음 예약 실행의 VERIFIED 및 REPORT OK를 확인한 뒤에만 검토를 마치고 GitHub 예약 제거 변경을 병합한다. 전환 전 GitHub에 더 최근 성공본이 생겼다면 상태를 대조한다. 두 저장소는 자동 동기화되지 않는다.
- 매시 07, 22, 37, 52분에 실행한다. 동일 서비스 실행 중에는 중복 실행되지 않는다. 실행 제한은 25분이다. 첫 실행 후 검증 실패 시 이전 보고서는 유지되며, DB에는 기존 validate.py가 이미 커밋한 관측이 남을 수 있다.
- DB와 보고서는 ~/.local/share/pulse-surge 아래에 있다. 기존 DB를 덮어쓰지 않는다. GitHub에 자동 업로드하지 않으므로 디스크 사용량을 확인하고 SQLite backup으로 별도 백업한다. GitHub의 실패 메일 대신 아래 로그로 확인한다.
- 중지 시 타이머를 끄고 진행 중인 수집이 끝난 뒤 DB를 보존한다. GitHub 수집 복귀 전 지역 허용 여부와 최신 상태 파일을 먼저 확인한다.

```sh
systemctl list-timers pulse-surge.timer --no-pager
sudo journalctl -u pulse-surge.service -n 30 --no-pager
sudo systemctl disable --now pulse-surge.timer
```
