// A chapter's quiz: one question at a time, the score at the end, and then
// either another try or the answers with their reasons.

import { useEffect, useRef, useState } from "react";
import { Blocks, Text } from "./Blocks";
import type { Question } from "./lib/learning";

const LETTER = "ABCDEFGH";

const isRight = (q: Question, picked: number[] = []) =>
  picked.length === q.right.length && q.right.every((i) => picked.includes(i));

export function Quiz({ questions }: { questions: Question[] }) {
  const [at, setAt] = useState(-1); // -1 before the start, questions.length at the end
  const [picked, setPicked] = useState<number[][]>([]);
  const [answers, setAnswers] = useState(false);
  const title = useRef<HTMLParagraphElement>(null);
  // The button just pressed is gone, so the focus goes to what replaced it.
  useEffect(() => {
    if (at >= 0) title.current?.focus({ preventScroll: true });
  }, [at]);

  const start = () => {
    setPicked([]);
    setAnswers(false);
    setAt(0);
  };
  const n = questions.length;
  const score = questions.filter((q, i) => isRight(q, picked[i])).length;

  if (at < 0) {
    return (
      <div className="quiz">
        <p>{n} questions on this chapter. Try them before you look back.</p>
        <div className="row">
          <button className="go" onClick={start}>
            Start
          </button>
        </div>
      </div>
    );
  }
  if (at < n) {
    const q = questions[at];
    const mine = picked[at] ?? [];
    const many = q.right.length > 1;
    const pick = (i: number) =>
      setPicked((all) => {
        const next = [...all];
        next[at] = !many ? [i] : mine.includes(i) ? mine.filter((x) => x !== i) : [...mine, i];
        return next;
      });
    return (
      <form
        className="quiz"
        onSubmit={(e) => {
          e.preventDefault();
          setAt(at + 1);
        }}
      >
        <p className="small soft" tabIndex={-1} ref={title}>
          Question {at + 1} of {n}
        </p>
        <fieldset key={at}>
          <legend>
            <Text text={q.ask} />
          </legend>
          {q.options.map((o, i) => (
            <label key={i}>
              <input type={many ? "checkbox" : "radio"} name="answer" checked={mine.includes(i)} onChange={() => pick(i)} />
              <span>
                <Text text={o} />
              </span>
            </label>
          ))}
        </fieldset>
        <div className="row">
          <button className="go" type="submit" disabled={mine.length === 0}>
            {at + 1 < n ? "Next question" : "See my score"}
          </button>
        </div>
      </form>
    );
  }
  return (
    <div className="quiz">
      <p tabIndex={-1} ref={title}>
        <b>
          {score} of {n} right.
        </b>{" "}
        {score === n ? "Well done." : !answers && "Read the chapter again and retry, or look at the answers."}
      </p>
      {(answers || score === n) &&
        questions.map((q, k) => (
          <div className="answer" key={k}>
            <p>
              <b>
                {k + 1}. <Text text={q.ask} />
              </b>
            </p>
            <ul className="options">
              {q.options.map((o, i) => {
                const right = q.right.includes(i);
                const mine = picked[k]?.includes(i);
                return (
                  <li key={i} className={right ? "right" : mine ? "wrong" : undefined}>
                    <span className="n">{LETTER[i]}</span>
                    <span>
                      <Text text={o} />
                      {(right || mine) && <small>{right ? (mine ? "Right, your answer" : "Right answer") : "Your answer"}</small>}
                    </span>
                  </li>
                );
              })}
            </ul>
            <Blocks blocks={q.why} />
          </div>
        ))}
      <div className="row">
        <button className={answers || score === n ? undefined : "go"} onClick={start}>
          Try again
        </button>
        {!answers && score < n && <button onClick={() => setAnswers(true)}>See the answers</button>}
      </div>
    </div>
  );
}
