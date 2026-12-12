# Detector labeling guide

One page of rules so every labeler (and every future you) boxes the same way.
Inconsistent boxes cost more accuracy than too few boxes.

## Classes

Create them in Roboflow in exactly this order so class ids stay stable across exports.

| id | class | what to box |
|---|---|---|
| 0 | `chaser` | Player on the pitch wearing a **white** headband |
| 1 | `keeper` | Player on the pitch wearing a **green** headband |
| 2 | `beater` | Player on the pitch wearing a **black** headband |
| 3 | `seeker` | Player on the pitch wearing a **yellow** headband |
| 4 | `player` | Player on the pitch whose headband you **cannot see** (back of head hidden, too small, blurred) |
| 5 | `referee` | Head referee and assistant referees on or at the edge of the pitch |
| 6 | `flag_runner` | The neutral runner wearing the flag |
| 7 | `quadball` | The quadball (volleyball) |
| 8 | `dodgeball` | Any of the three dodgeballs |
| 9 | `hoop` | The **ring** of a hoop, not the pole |

Positions are labeled now because it's nearly free while you're already boxing the
player. At training time they can be collapsed into a single `player` class if the
detector struggles; Phase 2 will re-derive position per track either way.

## Rules

**People**
- Box the full visible body, head to feet, tight. Include limbs; don't include a ball
  they're holding (that gets its own box).
- Partly hidden: box the visible part. Less than ~20% visible: skip.
- Label only people **in play**: on the pitch, or a knocked-out player running back to
  their hoop. Don't label benches, subs waiting in the substitution area, coaches,
  crowd, camera crew, or seekers waiting off pitch before the flag phase.
- Pile-ups: box every person you can separate. Overlapping boxes are fine.
- Guessing a position is worse than using `player`. If you'd need to squint, it's `player`.

**Balls**
- Box every visible ball, including one held in a hand. Box the ball only.
- Motion blur: box the whole blur streak.
- Tiny or far away: still box it, even if it's 6 px. Small-ball recall is the hardest
  part of this detector, and these examples are the most valuable ones in the set.
- Can't tell quadball from dodgeball? Look at the frames around it in the source video
  (the manifest has the timestamp). Still unsure: leave it unlabeled rather than guess.

**Hoops**
- Box the ring of every visible hoop, near and far, including partly cut off by the
  frame edge. Skip the pole and base.

**Broadcast overlays**
- Never label anything inside a picture-in-picture inset, score bug or other overlay.
  The inset is a second camera at a different scale; boxes there teach the detector
  nonsense. Label the main picture only, even where the overlay covers part of it.

**Frames to skip entirely** (mark as "null" or delete in Roboflow)
- Replays, scoreboards, crowd or bench close-ups, black or transition frames.
- The "images with no objects" case is still worth keeping when it's genuine play-less
  pitch footage — it teaches the model not to hallucinate balls.

## Speed tips
- Label ~300 frames by hand, train a Roboflow model on them, then switch on Label
  Assist with that model: you'll be correcting boxes instead of drawing them.
- Do one class family per pass through a batch if it helps focus (all balls, then all
  people). Many labelers find balls easier to catch this way.
- Use the `reason:*` tags from the upload to prioritise: `reason:flag_catch` frames are
  where the rare classes (`seeker`, `flag_runner`) live.
