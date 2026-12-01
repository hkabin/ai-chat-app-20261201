# AGENTS.md

## Operational Commands

패키지 매니저는 `pnpm`만 사용한다. `packageManager`는 `pnpm@12.23.0`이다. npm, yarn, bun으로 설치하거나 스크립트를 실행하지 않는다.

- 설치: `pnpm install`
- 개발 서버: `pnpm dev`
- 프로덕션 빌드: `pnpm build`
- 프로덕션 실행: `pnpm start`
- 린트: `pnpm lint`
- 타입 체크: `pnpm exec tsc --noEmit`
- UI 추가: `pnpm dlx shadcn@latest add <component>`

`typecheck`, `format`, `test` 스크립트는 `package.json`에 없다. 없는 스크립트를 실행하거나, 요청 없이 테스트·포맷 러너를 추가하지 않는다.

## Golden Rules

### Immutable

- MVP 범위만 구현한다. ORM은 도입하지 않는다. 대화와 MCP 서버 메타의 스키마 변경은 `supabase/migrations` SQL로 두고 Supabase에 반영한다.
- Gemini와 MCP는 Route Handler에서만 호출한다. Supabase 읽기·쓰기는 브라우저 클라이언트가 `NEXT_PUBLIC_SUPABASE_URL`과 `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`로 한다.
- 앱 비밀값은 `.env.local`에만 둔다. 예: `GEMINI_API_KEY`, `LLM_MODEL`. `.env*`는 커밋하지 않고, 코드·로그·localStorage에 그 키를 넣지 않는다. 사용자가 MCP 서버에 저장한 `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`만 연결이 끊긴 뒤에도 다시 연결할 수 있도록 localStorage에 남긴다. 그 값은 데이터베이스와 로그에 넣지 않는다.
- 채팅 스트리밍은 `app/api/chat/stream`의 SSE로 제공한다. 취소는 `AbortController`로 지원한다.
- LLM 오류 401, 403, 429, 5xx는 하나의 에러 코드와 사용자용 메시지로 매핑한다.
- `next.config.ts`의 `cacheComponents`, `partialPrefetching`, Turbopack CSS 로더(`@tailwindcss/turbopack`)를 요청 없이 제거하지 않는다.
- 소스 파일은 500줄 이하로 유지한다.

### Do

- Next.js App Router만 사용한다. 서버 로직은 Route Handler에 둔다.
- 상태는 React state와 작은 훅으로 충분하면 전역 스토어를 추가하지 않는다.
- UI는 shadcn/ui `base-nova`와 Tailwind CSS v4를 쓴다. 아이콘은 `lucide-react`만 쓴다. 세부 규칙은 [components/AGENTS.md](./components/AGENTS.md)를 따른다.
- 색은 `app/globals.css`의 CSS 변수를 쓴다. 다크 모드는 `.dark` 클래스다.
- 이메일로 로그인한 뒤에만 채팅과 Inspector를 연다. 대화는 그 계정의 `chats`, `messages`, `user_state`에 저장하고, 화면에서 채팅을 만들거나 삭제한다. MCP 서버 목록과 선택한 서버는 로그인한 사람이 함께 보는 `mcp_servers`, `ui_state`에 둔다. MCP 서버 메타는 비밀값을 빼고 저장한다. `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` 값만 localStorage에 남긴다. 공용 PC에서 민감정보 저장을 경고하는 배너를 둔다.
- 채팅 화면은 상단의 모델·서버 진입, 본문 타임라인(사용자/AI 버블, MCP 결과 카드), 하단 입력으로 구성한다. 입력의 `/`는 프롬프트 힌트 전용이다.
- 스트리밍은 첫 청크를 빨리 보여주고 로딩과 오류를 구분한다. 오류에는 재시도 동작을 둔다.
- 로그에서는 비밀 필드를 마스킹한다.

### Don't

- 요청되지 않은 기능, ORM, 전역 상태 라이브러리를 추가하지 않는다.
- `prefers-color-scheme`만으로 다크 모드를 처리하지 않는다.
- PostCSS 설정으로 Turbopack CSS 로더를 바꾸지 않는다.
- 클라이언트 번들에 `GEMINI_API_KEY`를 넣지 않는다.

## Project Context

브라우저에서 MCP 서버를 연결하고 Gemini와 대화하는 단일 웹 앱이다. 현재 구현은 App Router 골격과 shadcn 초기화까지다. 채팅, Route Handler, MCP 클라이언트는 아직 없다.

Tech stack: Next.js 16.4 App Router, React 19, TypeScript, Tailwind CSS 4.3, shadcn/ui `base-nova`, `@base-ui/react`, Lucide, pnpm.

## Standards & References

- 새 앱 코드는 `app/layout.tsx`처럼 큰따옴표와 세미콜론을 쓴다. `components/ui` 생성 파일의 포맷은 유지한다.
- import 별칭은 `@/*`이며 `tsconfig.json`을 따른다.
- 서버 컴포넌트를 기본으로 한다. 브라우저 API나 이벤트가 필요할 때만 `"use client"`를 붙인다.
- `README.md`는 create-next-app 안내만 담고, 패키지 매니저가 이 파일과 다르다. 실행과 제약은 이 파일을 따른다.
- Git 저장소가 없다. 사용자가 요청하기 전에는 `git init`이나 커밋을 하지 않는다. 커밋을 요청받으면 제목은 명령형으로 쓰고, 본문에 이유 한 문장을 둔다.
- 규칙과 코드가 어긋나면 이 파일의 업데이트를 제안한다. 명령어는 `package.json`에 있는 것만 적는다.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
