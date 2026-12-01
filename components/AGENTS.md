# 컴포넌트

## Module Context

shadcn/ui 프리미티브 경계다. 화면과 데이터 요청은 `app/`에 두고, 이 디렉터리에는 CLI로 추가한 UI만 둔다.

## Tech Stack & Constraints

- 스타일은 `base-nova`, base color는 `neutral`, 색은 CSS 변수, 아이콘은 `lucide`다. 설정 파일은 루트 `components.json`이다.
- 프리미티브는 `@base-ui/react`다. Radix 패키지를 추가하지 않는다.
- 클래스 결합은 `cn` 패키지다. 앱 코드는 `@/lib/utils`의 `cn`을 쓴다.
- Tailwind CSS v4다. `tailwind.config`는 없다. 토큰은 `app/globals.css`에 있다.
- CSS는 `next.config.ts`의 `@tailwindcss/turbopack` 로더로 처리한다.

## Implementation Patterns

- 컴포넌트 추가 명령: `pnpm dlx shadcn@latest add <component>`. 레지스트리 소스를 직접 붙여 넣지 않는다.
- 생성 경로는 `components/ui/<name>.tsx`다. CLI가 `"cn"`을 import하면 그 import를 바꾸지 않는다.
- 배리언트는 생성 파일의 `cva`를 확장하지 않는다. 호출부에서 `variant`와 `className`으로 조합한다.
- 아이콘은 `lucide-react`만 사용한다.

## Testing Strategy

컴포넌트 전용 테스트 스크립트는 없다. 변경 후 `pnpm lint`와 `pnpm exec tsc --noEmit`을 실행한다. UI 동작은 `pnpm dev`에서 클릭, 키보드, 로딩, 오류 상태를 확인한다.

## Local Golden Rules

### Do

- 시맨틱 마크업과 키보드 조작을 유지한다.
- 색, 모서리, 서체는 `app/globals.css` 토큰(`bg-background`, `text-foreground`, `font-sans`)을 사용한다.

### Don't

- 포맷을 맞추려고 `components/ui`를 수정하지 않는다. 확인된 버그가 아니면 CLI 결과를 유지한다.
- `shadcn init`을 다시 실행하지 않는다. `components.json`이 이미 있다.
- 이 디렉터리에 채팅 화면이나 데이터 fetch를 넣지 않는다.
