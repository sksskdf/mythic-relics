---
name: sweep
description: 지휘 세션이 열린 PR을 훑어 관문을 넘은 것을 병합하고 뒷정리할 때 쓴다. 도장이 다 찍힌 PR이 생겼을 때, 세션을 다시 열어 지금 무엇이 열려 있는지 볼 때, 병합 뒤 장부와 시험판을 고칠 때 먼저 연다.
---

# 훑기 · 병합 · 뒷정리

## 1. 훑는다

```
node scripts/flow/sweep.mjs
```

PR마다 다섯 가운데 하나로 나온다.

| 판정 | 뜻 | 할 일 |
| --- | --- | --- |
| 넣을 수 있다 | 마지막 커밋에 도장 셋, 대상이 기본 브랜치, 충돌 · 선행 · 보류 없음 | 2로 |
| 기다린다 | 까닭이 적혀 나온다 | 도장 없음 → `check-pr`. 충돌 → 만든 세션에 `origin/main` 을 합치게 한다. 선행 → 그 PR부터. 대상이 main 이 아니다 → 아래 「쌓인 PR」 |
| 보류 | 라벨 「보류」 | 사용자가 풀라고 할 때까지 둔다 |
| 양식 밖 | 본문에 `Closes #이슈` 가 없다 | 손대지 않는다. 우리 일이면 만든 세션에 양식을 채우게 한다 |
| 남의 PR | 저장소 주인이 만든 것이 아니다 | 손대지 않는다 |

### 쌓인 PR

본문에 `선행: #N` 이 있는 PR 은 선행이 들어간 뒤 셋을 한다.

1. 대상이 선행의 브랜치로 남아 있으면 `node scripts/flow/gh.mjs pr edit <PR> --base main`.
2. 선행은 squash 로 들어가 그 브랜치의 옛 커밋이 main 에 없다. 선행의 마지막 커밋을 `node scripts/flow/gh.mjs pr view <선행> --json headRefOid` 로 읽어(병합하면 원격 브랜치는 지워진다), 만든 세션에 아래 세 줄을 한 줄씩 시킨다. rebase 가 충돌로 멈추면 push 하지 않는다.
   - `git fetch origin main pull/<선행>/head`
   - `git rebase --onto origin/main <그 커밋>`
   - `git push --force-with-lease`
3. 커밋이 바뀌었으니 검사 도장(`node scripts/flow/stamp.mjs check`)부터 `check-pr` 를 다시 돈다.

## 2. 넣는다

```
node scripts/flow/sweep.mjs land 251 252    # 그 PR 들 (번호는 # 없이 띄어 쓴다)
node scripts/flow/sweep.mjs land --all      # 넣을 수 있는 것 모두
node scripts/flow/sweep.mjs land --all --dry-run   # 무엇이 들어갈지만 본다
```

- 번호도 `--all` 도 없거나 모르는 인자가 있으면 아무것도 넣지 않는다.
- draft 면 ready 로 바꾸고 squash 로 넣는다. 도장이 찍힌 그 커밋만 들어간다: 판정 뒤에 새 커밋이 올라왔으면 깃허브가 거절한다.
- `gh pr merge` 를 직접 부르지 않는다(훅이 막는다). 관문을 건너뛰어야 하는 일은 사용자가 그러라고 한 때에만, 그 한 번만 한다.
- 넣기 전에 사용자에게 묻지 않는다. 다만 사용자가 「넣기 전에 보여 달라」고 한 일은 라벨 「보류」를 달아 두고 시험판부터 올린다.

## 3. 뒷정리

```
git fetch --prune
git worktree list                            # 들어간 PR 의 워크트리
git branch -vv                               # [gone] 이 붙은 로컬 브랜치
```

- 들어간 PR의 워크트리는 커밋하지 않은 것이 없는지 본 뒤 `git worktree remove <경로>`, 로컬 브랜치는 `git branch -D <이름>` 으로 지운다. 원격 브랜치는 병합하면 저장소가 지운다.
- 서브에이전트의 워크트리(`.claude/worktrees/agent-…`)도 같은 방법으로 지운다. 그 워크트리가 처음 달고 나온 `worktree-agent-…` 브랜치도 `git branch -D` 로 지운다.
- 그 일을 맡았던 작업 세션은 보관한다.
- 본 체크아웃을 `git pull --ff-only` 로 맞춘다.
- PR을 둘 이상 넣었거나, 넣은 PR이 만들어진 뒤 main에 다른 것이 들어가 있었으면 `node scripts/flow/station.mjs main` 뒤 검사대에서 `npm run check` 를 한 번 돌린다. 도장은 PR의 마지막 커밋만 본 것이라, main에서 합쳐진 결과는 아무도 검사하지 않았다. 깨졌으면 고치는 일을 바로 연다(`open-task`).

## 4. 시험판

게임 화면이나 동작이 달라지는 PR이 들어갔으면 사용자가 해 볼 시험판을 새로 올린다. 올리는 곳과 방법은 장부의 「환경」에 있다. 올린 뒤 사용자에게 주소와 무엇이 달라졌는지를 한두 줄로 알린다.

## 5. 장부

`workspace/장부.md` 를 고쳐 커밋하고 바로 올린다(`workspace` 브랜치는 PR 없이 올린다).

- 「진행 상태」: 들어간 일을 열린 작업에서 빼고, 다음 할 일과 결정 대기를 지금에 맞춘다. 세션을 열 때 저절로 읽히는 부분이라 45줄을 넘기지 않는다.
- 「정한 것」: 사용자가 정한 것과 그 까닭을 날짜와 함께 한 줄. 사용자의 말은 그대로 옮긴다.
- 다 끝난 일의 경과는 적지 않는다. PR과 커밋에 있다.
