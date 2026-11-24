/**
 * Quiz answer validation utilities.
 */

/** True when the learner actually gave an answer (null/undefined/'' = skipped). */
function isBlank(value) {
  return value === null || value === undefined || value === '';
}

// Fill-blank answers are forgiving about things that are not the point of the
// question, so phone users are not marked wrong for their keyboard:
//  - all whitespace and letter case are ignored (`print( )` == `PRINT()`)
//  - straight and curly quotes are ignored (`"w"`, `“w”`, `'w'` == `w`)
//  - a trailing `()` or full stop/colon/semicolon/comma is ignored
//    (`max()` == `max`, `break.` == `break`)
function normalizeFill(value) {
  return String(value)
    .replace(/[\u2018\u2019\u201A\u201B\u201C\u201D\u201E\u201F\u00B4`'"]/g, '')
    .replace(/\s+/g, '')
    .toLowerCase()
    .replace(/[.;:,!]+$/, '')
    .replace(/\(\)$/, '');
}

// `json.loads`, `fruits.append`, `super().__init__`: the learner typed the
// object in front of the blank too. Keep only the part after the last dot.
function afterLastDot(normalized) {
  const i = normalized.lastIndexOf('.');
  return i > 0 && i < normalized.length - 1 ? normalized.slice(i + 1).replace(/\(\)$/, '') : null;
}

export function validateAnswer(question, userAnswer) {
  // A skipped question is never correct. (Without this, `Boolean(null)` equals
  // a True/False answer of false, so skipping scored as right.)
  if (isBlank(userAnswer)) return false;

  if (question.type === 'multiple-choice') {
    return String(userAnswer) === String(question.correctAnswer);
  }
  if (question.type === 'true-false') {
    return Boolean(userAnswer) === Boolean(question.correctAnswer);
  }
  if (question.type === 'fill-blank') {
    const normalized = normalizeFill(userAnswer);
    if (normalized === '') return false;
    const expected = (Array.isArray(question.correctAnswer) ? question.correctAnswer : [question.correctAnswer])
      .map(normalizeFill);
    if (expected.includes(normalized)) return true;
    const tail = afterLastDot(normalized);
    return tail !== null && expected.some((e) => !e.includes('.') && e === tail);
  }
  return false;
}

export function validateQuizAnswers(questions, answers) {
  return questions.map((q, i) => validateAnswer(q, answers[i]));
}
