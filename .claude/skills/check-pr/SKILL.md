---
name: check-pr
description: 지휘 세션이 PR 하나를 검토할 때 쓴다. 그 PR의 마지막 커밋을 검사대에 올려 리뷰와 QA를 돌리고, 결과를 PR 댓글로 남기고, 리뷰 · QA 도장을 찍는다. 작업 세션이 끝났다고 보고했을 때, 고칠 것을 반영한 새 커밋이 올라왔을 때 먼저 연다.
---

# PR 검토

만든 세션의 보고를 믿고 넣지 않는다. 올라간 커밋 그대로를 다른 눈이 본다. 도장은 커밋에 붙으므로, 새 커밋이 올라오면 이 절차를 다시 돈다.

## 1. 검사대에 올린다

```
node scripts/flow/sweep.mjs                 # 지금 판정: 무엇이 비었나
node scripts/flow/station.mjs <PR 번호>      # station/ 에 그 PR 의 마지막 커밋
```

- 검사대는 하나다. 한 번에 PR 하나만 본다.
- 검사 도장이 없으면(클라우드 세션이 만든 PR 등) 검사대에서 `node scripts/flow/stamp.mjs check` 를 돌려 찍는다. 실패하면 아래를 건너뛰고 만든 세션에 돌려보낸다.

## 2. 리뷰

`pr-reviewer` 에이전트에 PR 번호, 이슈 번호, 검사대 경로를 준다. 만든 세션의 보고나 내 짐작은 주지 않는다.

## 3. QA

- 화면이나 동작이 바뀐 PR: 리뷰에 막는 것이 없으면 `screen-qa` 에이전트에 PR 번호, 이슈 번호, 검사대 경로, 근거 폴더(`workspace/자료/qa/<PR 번호>-<커밋 앞 7자>/`)를 준다. 리뷰와 QA는 차례로 돌린다(검사대에서 무거운 검사가 겹치지 않게).
- 화면도 동작도 바뀌지 않은 PR(도구 · 문서 · 시험만): 바뀐 파일 목록으로 그렇다는 것을 직접 확인하고 QA는 「해당 없음」으로 찍는다.

## 4. 남기고 찍는다

지휘 세션의 자리(본 체크아웃)나 검사대에서 한다. 만든 세션의 체크아웃에서는 리뷰 · QA 도장이 거절된다.

```
node scripts/flow/gh.mjs pr comment <PR> --body-file <리뷰 글>      # 찍힌 댓글 주소가 나온다
node scripts/flow/stamp.mjs review <PR> --pass --url <댓글 주소>
node scripts/flow/stamp.mjs review <PR> --fail --url <댓글 주소>     # 막는 것이 있을 때

node scripts/flow/stamp.mjs qa <PR> --pass --url <QA 댓글 주소>
node scripts/flow/stamp.mjs qa <PR> --na "화면과 동작을 바꾸지 않았다"
```

- QA 근거 그림은 장부 브랜치에 올린 뒤 댓글에 건다: `workspace/` 에서 `git add 자료/qa/… && git commit && git push`, 댓글에는 `![장면](https://github.com/<주인>/<저장소>/blob/workspace/자료/qa/<폴더>/<파일>?raw=true)`.
- 에이전트가 돌려준 글은 줄이지 않고 그대로 남긴다. 「확인하지 못한 것」도 그대로 둔다.

## 5. 고칠 것이 있으면

- 리뷰 · QA 글의 주소를 만든 세션에 보내 고치게 한다. 무엇을 어떻게 고칠지는 글에 있는 대로다: 다시 풀어 쓰다가 달라지지 않게 한다.
- 「고치면 좋은 것」은 만든 세션이 고르게 둔다. 관문은 「막는 것」만 본다.
- 새 커밋이 올라오면 1부터 다시 돈다. 같은 곳에서 두 번 막히면 일을 더 잘게 자르거나 모델을 한 단계 올린다.

## 6. 다 찍혔으면

`sweep` 스킬로 넘어간다.
