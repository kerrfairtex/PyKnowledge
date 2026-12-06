/**
 * Lightweight JSON schema validation for content files.
 */

export class ContentValidationError extends Error {
  constructor(message, details = []) {
    super(message);
    this.name = 'ContentValidationError';
    this.details = details;
  }
}

function isNonEmptyString(val) {
  return typeof val === 'string' && val.trim().length > 0;
}

function isStringArray(val) {
  return Array.isArray(val) && val.every((v) => typeof v === 'string');
}

export function validateLessonsSchema(data) {
  const errors = [];

  if (!data || typeof data !== 'object') {
    throw new ContentValidationError('lessons.json must be a JSON object');
  }

  if (!isNonEmptyString(data.version)) {
    errors.push('Missing or invalid "version" field');
  }

  if (!Array.isArray(data.modules) || data.modules.length === 0) {
    errors.push('"modules" must be a non-empty array');
  } else {
    data.modules.forEach((mod, i) => {
      if (!isNonEmptyString(mod.id)) errors.push(`modules[${i}].id is required`);
      if (!isNonEmptyString(mod.title)) errors.push(`modules[${i}].title is required`);
      if (!isNonEmptyString(mod.description)) errors.push(`modules[${i}].description is required`);
      if (mod.prerequisite !== null && mod.prerequisite !== undefined && !isNonEmptyString(mod.prerequisite)) {
        errors.push(`modules[${i}].prerequisite must be a string or null`);
      }
      if (!Array.isArray(mod.lessons) || mod.lessons.length === 0) {
        errors.push(`modules[${i}].lessons must be a non-empty array`);
      } else {
        mod.lessons.forEach((lesson, j) => {
          if (!isNonEmptyString(lesson.id)) errors.push(`modules[${i}].lessons[${j}].id is required`);
          if (!isNonEmptyString(lesson.title)) errors.push(`modules[${i}].lessons[${j}].title is required`);
          if (!lesson.content || !Array.isArray(lesson.content.sections)) {
            errors.push(`modules[${i}].lessons[${j}].content.sections is required`);
          }
        });
      }
    });
  }

  if (errors.length > 0) {
    throw new ContentValidationError('lessons.json validation failed', errors);
  }

  return data;
}

export function validateQuizzesSchema(data) {
  const errors = [];
  const validTypes = ['multiple-choice', 'true-false', 'fill-blank'];

  if (!data || typeof data !== 'object') {
    throw new ContentValidationError('quizzes.json must be a JSON object');
  }

  if (!isNonEmptyString(data.version)) {
    errors.push('Missing or invalid "version" field');
  }

  if (!Array.isArray(data.quizzes) || data.quizzes.length === 0) {
    errors.push('"quizzes" must be a non-empty array');
  } else {
    data.quizzes.forEach((quiz, i) => {
      if (!isNonEmptyString(quiz.id)) errors.push(`quizzes[${i}].id is required`);
      if (!isNonEmptyString(quiz.title)) errors.push(`quizzes[${i}].title is required`);
      // Optional: draw this many questions per attempt from a larger bank.
      if (quiz.questionsPerAttempt !== undefined) {
        const n = quiz.questionsPerAttempt;
        const bank = Array.isArray(quiz.questions) ? quiz.questions.filter((q) => q && q.reviewPrompt !== true).length : 0;
        if (!Number.isInteger(n) || n < 1 || n > bank) {
          errors.push(`quizzes[${i}].questionsPerAttempt must be a whole number from 1 to ${bank}`);
        }
      }
      // Optional: at least this many "read this code" questions per attempt.
      if (quiz.codePerAttempt !== undefined) {
        const codeQs = Array.isArray(quiz.questions) ? quiz.questions.filter((q) => q && q.code && q.reviewPrompt !== true).length : 0;
        if (!Number.isInteger(quiz.codePerAttempt) || quiz.codePerAttempt < 0 || quiz.codePerAttempt > codeQs) {
          errors.push(`quizzes[${i}].codePerAttempt must be a whole number from 0 to ${codeQs} (its code questions)`);
        }
      }
      if (!Array.isArray(quiz.questions) || quiz.questions.length === 0) {
        errors.push(`quizzes[${i}].questions must be a non-empty array`);
      } else {
        const seenIds = new Set();
        const seenText = new Set();
        let scorable = 0;
        quiz.questions.forEach((q, j) => {
          // A question must appear only once per quiz (same id or same wording),
          // otherwise a student is asked the identical question twice.
          if (q.id !== undefined) {
            if (seenIds.has(q.id)) errors.push(`quizzes[${i}].questions[${j}] repeats id "${q.id}"`);
            seenIds.add(q.id);
          }
          // Code questions share a prompt ("What does this code print?"), so
          // the code is part of what makes a question unique.
          const key = `${String(q.question || '').trim().toLowerCase()}\n${String(q.code || '').trim()}`;
          if (key) {
            if (seenText.has(key)) errors.push(`quizzes[${i}].questions[${j}] repeats an earlier question's wording`);
            seenText.add(key);
          }
          if (q.reviewPrompt !== true) scorable += 1;
          if (!validTypes.includes(q.type)) {
            errors.push(`quizzes[${i}].questions[${j}].type must be one of: ${validTypes.join(', ')}`);
          }
          if (!isNonEmptyString(q.question)) {
            errors.push(`quizzes[${i}].questions[${j}].question is required`);
          }
          // Optional text shown after the quiz is submitted: why the answer is right.
          if (q.explanation !== undefined && !isNonEmptyString(q.explanation)) {
            errors.push(`quizzes[${i}].questions[${j}].explanation must be a non-empty string when present`);
          }
          if (q.code !== undefined && !isNonEmptyString(q.code)) {
            errors.push(`quizzes[${i}].questions[${j}].code must be a non-empty string when present`);
          }
          if (q.type === 'multiple-choice' && !Array.isArray(q.options)) {
            errors.push(`quizzes[${i}].questions[${j}].options is required for multiple-choice`);
          }
          if (q.type === 'fill-blank' && !isStringArray(q.correctAnswer) && typeof q.correctAnswer !== 'string') {
            errors.push(`quizzes[${i}].questions[${j}].correctAnswer is required for fill-blank`);
          }
        });
        // Self-check (reviewPrompt) questions are not scored; a quiz with too
        // few scored questions cannot reach the pass mark.
        if (scorable === 0) {
          errors.push(`quizzes[${i}] has no scored questions`);
        }
      }
    });
  }

  if (errors.length > 0) {
    throw new ContentValidationError('quizzes.json validation failed', errors);
  }

  return data;
}

export function validateContentIntegrity(lessonsData, quizzesData) {
  const lessonIds = new Set();
  lessonsData.modules.forEach((mod) => {
    mod.lessons.forEach((l) => lessonIds.add(l.id));
  });

  const errors = [];
  quizzesData.quizzes.forEach((quiz) => {
    // A quiz normally shares its lesson's id (one quiz per lesson), but
    // special assessments like the capstone may use their own id and point
    // at an anchor lesson via lessonId instead.
    if (!lessonIds.has(quiz.id) && !lessonIds.has(quiz.lessonId)) {
      errors.push(`Quiz "${quiz.id}" has no matching lesson`);
    }
  });

  const moduleIds = new Set(lessonsData.modules.map((m) => m.id));
  lessonsData.modules.forEach((mod) => {
    if (mod.prerequisite && !moduleIds.has(mod.prerequisite)) {
      errors.push(`Module "${mod.id}" references unknown prerequisite "${mod.prerequisite}"`);
    }
  });

  if (errors.length > 0) {
    throw new ContentValidationError('Content integrity check failed', errors);
  }
}
