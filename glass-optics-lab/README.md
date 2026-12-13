# Glass Optics Lab

독립 실행·독립 리포지토리 분리가 가능한 **3D 물리 광학 글래스모피즘 · 컬러드 글래스 · 2D 팔레트 · 커스텀 조명 스튜디오**입니다.

## 주요 기능
- **2D XY 일괄 팔레트 (Bilinear 4-Corner Sampler):** 개별 슬라이더 20개를 만지는 대신 `유리 물성 2D 패드`와 `컬러드 글래스 · 바닥 투영 2D 패드`를 드래그해 물리적으로 조화로운 수치를 한 번에 배분합니다.
- **실제 배경 광학 굴절 (`SVG feDisplacementMap`) + RGB 분산:** 스넬 법칙 기반 128×128 베벨 렌즈 노멀맵을 생성해 배경이 카드 가장자리에서 실제로 휘어져 보이도록 렌더링합니다.
- **방향성 바닥 코우스틱 투영 (Floor Caustics):** 활성 주광원 위치 `(x, y)`에 따라 반대 방향 바닥으로 집광된 빛(컬러드 글래스는 동일 색광)이 투영됩니다.
- **커스텀 조명 · 배경 스튜디오:** 최대 8개의 광원(상단 키라이트 / 스팟 / 앰비언트 / 하단 업라이트)을 생성·유지·삭제·드래그 배치하고 배경 스타일·색상을 자유롭게 실험할 수 있습니다.
- **범용 내보내기:** JSON 복사, 순수 CSS 토큰 + SVG 필터 복사, 또는 로컬 대상 파일(`GLASS_TOKENS_TARGET`) 직접 저장을 지원합니다.

## 독립 실행
```bash
cd glass-optics-lab
npm install
npm run dev
# -> http://localhost:5174
```

## 다른 프로젝트의 토큰 파일에 직접 저장하기
환경변수 `GLASS_TOKENS_TARGET`에 대상 프로젝트의 `glassTokens.json` 경로를 지정하면, 랩의 **저장** 버튼이 해당 프로젝트 파일에 바로 기록합니다.

```powershell
# PowerShell 예시 (예: body-signal 연동)
$env:GLASS_TOKENS_TARGET = "..\body-signal\src\styles\glassTokens.json"
npm run dev
```

## 별도 Git 프로젝트로 분리하기
`glass-optics-lab/` 폴더에는 상위 프로젝트에 대한 상대 경로 import가 **전혀 없습니다.** 폴더 전체를 원하는 새 디렉터리로 복사한 뒤 `git init` 후 바로 독립 프로젝트로 사용할 수 있습니다.
