# 맵 추가하기

새 맵은 `src/game/maps/<맵-id>/` 폴더 하나에 작성합니다. 폴더 이름이 맵 ID이므로 팀에서 중복되지 않는 소문자 케밥 케이스 이름을 사용합니다. Vite가 바로 아래 폴더의 `map.ts`를 찾아 메뉴 항목을 생성하고, 플레이어가 선택한 맵의 게임 코드를 불러옵니다.

## 필수 파일

```text
salt-flats/
  map.ts
  SaltFlats.ts
  cover.webp
```

`map.ts`는 메뉴 이름, 배경 이미지 URL, 월드 생성 함수를 기본 내보내기로 제공합니다. 정적 import는 메뉴에 필요한 에셋에 사용하고 월드 구현은 `create` 안에서 동적으로 import합니다. 아래 두 TypeScript 파일과 배경 이미지를 새 폴더에 추가하면 바로 실행할 수 있습니다.

```ts
// map.ts
import type { MapDefinition } from "../../MapDefinition";
import artwork from "./cover.webp";

export default {
  title: "Salt Flats",
  artwork,
  async create(context) {
    const { createSaltFlats } = await import("./SaltFlats");
    return createSaltFlats(context);
  },
} satisfies MapDefinition;
```

```ts
// SaltFlats.ts
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { MapContext, MapWorld } from "../../MapDefinition";
import { Terrain } from "../../Terrain";

export function createSaltFlats({ scene }: MapContext): MapWorld {
  const material = new StandardMaterial("salt", scene);
  const terrain = Terrain.createGround(scene, material, () => 0, (colors, offset) => {
    colors.set([0.91, 0.86, 0.77, 1], offset);
  });
  return { terrain, spawn: { x: 0, z: 0, yaw: 0 } };
}
```

## 선택 설정

- `order`가 작은 맵부터 표시됩니다. 값이 없거나 같으면 폴더 이름으로 정렬합니다. 첫 번째 맵이 기본 선택입니다.
- `portraitArtwork`와 `theme`으로 세로 화면 배경과 버튼 색상을 설정할 수 있습니다. `ambience`는 반복 재생할 환경음의 URL과 볼륨을 받습니다.
- 월드가 `spawn`을 생략하면 플레이 영역 중앙에서 시작합니다. `traversal`을 제공하면 해당 이동 규칙과 시작 위치를 사용합니다.
- 월드의 `update`에서 재해나 적을 갱신하고, 필요하면 `complete()`를 호출해 게임을 완료합니다. `minimap`에는 미니맵 위에 표시할 HTML 요소를 반환할 수 있습니다.
- 새 맵의 이미지와 모델, 소리는 맵 폴더에 두고 import로 URL을 받습니다. 외부 파일을 참조하는 모델은 필요한 파일도 함께 관리합니다.

`npm run dev`에서 카드 선택과 게임 시작을 확인하고, `npm run build`로 배포 빌드를 확인합니다. 배포된 사이트에 반영하려면 새 폴더가 포함된 빌드를 배포합니다.
