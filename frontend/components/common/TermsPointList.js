'use client';

/**
 * Parses saved onboarding T&C text into structured { title, points[] }.
 * Handles both numbered lists ("1. ..."), bullet points ("• ..."), and multi-line clauses.
 */
export function parseTermsToPoints(text = '', defaultTitle = '') {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
  const titleLines = [];
  const points = [];
  let collectingTitle = true;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      if (collectingTitle && titleLines.length > 0) collectingTitle = false;
      continue;
    }
    collectingTitle = false;
    const numbered = line.match(/^\d+\.\s+(.*)$/);
    const bulleted = line.match(/^[•\-*]\s+(.*)$/);
    if (numbered) {
      points.push(numbered[1].trim());
    } else if (bulleted) {
      points.push(bulleted[1].trim());
    } else if (titleLines.length === 0 && points.length === 0 && !line.endsWith('.')) {
      titleLines.push(line);
    } else {
      points.push(line);
    }
  }

  return {
    title: titleLines[0] || defaultTitle || '',
    points: points.filter(Boolean),
  };
}

/**
 * Serializes { title, points[] } into numbered plain text persisted in MongoDB.
 */
export function serializePointsToTerms(title = '', points = []) {
  const cleanPoints = (points || [])
    .map((p) => String(p || '').replace(/\s*\n+\s*/g, ' ').trim())
    .filter(Boolean)
    .map((p, idx) => `${idx + 1}. ${p}`);
  const cleanTitle = String(title || '').trim();
  return cleanTitle ? `${cleanTitle}\n\n${cleanPoints.join('\n')}` : cleanPoints.join('\n');
}

/**
 * Renders saved T&C point-by-point cleanly in onboarding modals & registration steps.
 */
export default function TermsPointList({
  text = '',
  defaultTitle = 'Terms & Conditions',
  badgeClass = 'bg-primary-100 text-primary-700 border border-primary-200',
  itemClass = 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-200/80 dark:border-slate-700/60',
}) {
  const { title, points } = parseTermsToPoints(text, defaultTitle);

  if (points.length === 0) {
    return (
      <pre className="whitespace-pre-wrap text-xs sm:text-sm text-gray-700 dark:text-slate-300 font-sans leading-relaxed">
        {text}
      </pre>
    );
  }

  return (
    <div className="space-y-3">
      {title && (
        <h4 className="font-bold text-sm sm:text-base text-gray-900 dark:text-white border-b border-gray-200 dark:border-slate-700 pb-2">
          {title}
        </h4>
      )}
      <div className="space-y-2">
        {points.map((pt, idx) => (
          <div
            key={idx}
            className={`flex items-start gap-2.5 p-2.5 rounded-xl border ${itemClass}`}
          >
            <span
              className={`flex-shrink-0 w-6 h-6 rounded-lg text-xs font-bold flex items-center justify-center mt-0.5 ${badgeClass}`}
            >
              {idx + 1}
            </span>
            <p className="text-xs sm:text-sm text-gray-700 dark:text-slate-300 leading-relaxed flex-1">
              {pt}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
