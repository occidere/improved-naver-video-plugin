# improved-naver-video-plugin
네이버 **카페 / 블로그 동영상**을 위한 추가 기능들을 모아놓은 확장 플러그인입니다.

>Disclaimer: 기능은 언제든 추가 / 수정될 수 있습니다.


## 1. 설치
- Chrome 웹 스토어: https://chrome.google.com/webstore/detail/improved-naver-video-plug/baoedklaoahloonjpncnhkjhcefldheb

## 2. 기능

[![사용법 예시](https://postfiles.pstatic.net/MjAyMzA2MDZfMjMz/MDAxNjg2MDU3NDcwNDI0.FBoAG5kdDaIxp9oqvfL7NIcb4gswH2iVMZzLloVrO64g.Rd1_b0MHhcxtsxtyxqk87wj-WmIVMev9fdPpJd4y6m8g.PNG.occidere/youtube.png?type=w773)](https://www.youtube.com/watch?v=UL6zXFaOtqU)

![image](https://github.com/occidere/improved-naver-video-plugin/assets/20942871/2afb8cdc-54c3-4bce-a087-10e4bbdd3bfc)


### 2.1. 동영상의 기본 화질을 최대 해상도로 적용
- 동영상 재생 시 기존 480p / 720p 로 설정되어 있는 기본 재생 해상도를 최대 화질로 자동으로 변경해줍니다.
    - ex) 1080p, 720p, 480p, 270p 가 있는 경우 1080p 를 자동으로 사용
- 현재 재상중인 화질을 우측 하단에 보여줍니다.
- 체크박스를 체크하여 활성화 한 뒤 새로고침 하면 적용됩니다.
- 체크박스를 해제하여 비활성화 한 뒤 새로고침을 하면 다시 기본 (480/720) 화질로 재생됩니다.

### 2.2. 동영상 배속 표시
- 현재 동영상의 배속을 표시합니다.
    - ex) 0.5x, 1.0x, 1.5x, 2.0x

### 2.3. 첫번째 영상 자동재생
- 첫번째 동영상을 자동으로 재생합니다.

### 2.4. 기본 음량 설정
- 모든 네이버 동영상의 기본 음량을 고정할 수 있습니다

### 2.5. 쉬운 동영상 재생 클릭
- 동영상을 처음 재생할 때 플레이어 내 아무 곳이나 눌러도 재생이 시작됩니다.

### 적용 결과
![desc1](https://github.com/occidere/improved-naver-video-plugin/assets/20942871/d401ada6-100b-4628-97f0-37f30a458e19)



## 3. 사용 방법 및 기능 추가 등 문의
- GitHub Issues: https://github.com/occidere/improved-naver-video-plugin/issues/new/choose

## 4. Contribute
- 오타 수정이나 버그 픽스, 신규 기능 추가 등 컨트리뷰션에 대해선 항상 환영입니다 😄

### 로컬 테스트

```sh
npm ci
npx playwright install chromium
npm test
npm run test:extension
npm run test:live
```

회귀 테스트는 현재 Prism PC 플레이어의 주요 DOM 구조를 재현하여 지연 로딩,
최대 화질 선택, 배속 변경, 음량, 설정 변경 및 게시글 이동을 확인합니다.
별도로 `test:extension`은 실제 MV3 확장 설치와 동일 출처 iframe에서의
콘텐츠 스크립트 삽입 및 설정 변경을 검증합니다.
`test:live`는 공개 카페·블로그 예제에서 화질·배속 메뉴, 재생 및 자동재생,
다중 동영상, 볼륨 UI·단축키·증폭 및 재재생, 시간 이동, 설정 변경까지 검증합니다.
네트워크와 게시글 상태에 따라 실패할 수 있습니다.
