// Regenerates survey_form.tex from the app's question list.
//   node gen_survey_form.mjs && latexmk -pdf survey_form.tex
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GROUPS, QUESTIONS, MODES } from '../../server/src/survey/questions.js';

const esc = (s) => String(s).replace(/([&%$#_{}])/g, '\\$1').replace(/–/g, '--').replace(/’/g, "'");
const box = '$\\square$';

let out = String.raw`\documentclass[10pt,a4paper]{article}
\usepackage[margin=0.7in]{geometry}
\usepackage[T1]{fontenc}
\usepackage{lmodern,amssymb,enumitem,xcolor,fancyhdr}
\usepackage[colorlinks=false]{hyperref}
\definecolor{forest}{HTML}{16302B}
\setlength{\parindent}{0pt}\setlength{\parskip}{0.5em}
\pagestyle{fancy}\fancyhf{}
\fancyhead[L]{\small WildAlert community survey}
\fancyhead[R]{\small SIT Tumakuru, Community Project 2026--27}
\fancyfoot[C]{\small Anonymous. Do not write names or phone numbers on this form.}
\newcommand{\opt}[1]{\hspace{1.2em}\mbox{$\square$\ #1}}
\newcommand{\blank}[1]{\rule[-2pt]{#1}{0.4pt}}
\begin{document}
`.replace(/\$\{'\$'\}/g, '$');

const intro = String.raw`
\textbf{Read this aloud before asking anything.} We are students of Siddaganga Institute of Technology, Tumakuru, doing a college project on how injured wild animals and birds get help. May I ask you a few questions? It takes about five minutes. It is voluntary, you can stop at any time, and we will not write down your name or phone number. Answers are used only for our college project and are reported as totals.

${box} \textbf{The respondent agrees to take part.} (If not, stop here and thank them.)

\begin{tabular}{@{}ll@{}}
Date: \blank{3cm} & Area / village / ward: \blank{5cm}\\[0.6em]
Collected by: \blank{4.5cm} & Mode: ${box} in person \ ${box} phone \ ${box} online\\
\end{tabular}
`;

GROUPS.forEach((g, gi) => {
  out += `\\section*{\\textcolor{forest}{Form ${gi + 1} of ${GROUPS.length}: ${esc(g.label)}}}\n${gi === 0 ? '' : ''}`;
  out += intro + '\n\\vspace{0.4em}\\hrule\\vspace{0.6em}\n';
  const qs = QUESTIONS.filter((q) => q.groups.includes(g.id));
  out += '\\begin{enumerate}[leftmargin=1.6em,itemsep=0.55em]\n';
  for (const q of qs) {
    out += `\\item ${esc(q.text)}${q.required ? ' $^{*}$' : ''}\\\\\n`;
    if (q.type === 'single' || q.type === 'multi') {
      // Multiple-choice: one option per line (long labels). Single-choice: inline.
      out += q.options.map((o) => `\\opt{${esc(o.label)}}`).join(q.type === 'multi' || q.options.reduce((n, o) => n + o.label.length, 0) > 50 ? '\\\\\n' : '\n') + '\n';
    } else if (q.type === 'number') {
      out += `\\hspace{1.2em}Number: \\blank{3cm}\n`;
    } else {
      out += '\\\\[0.2em]\\blank{0.9\\linewidth}\\\\[0.9em]\\blank{0.9\\linewidth}\n';
    }
  }
  out += '\\end{enumerate}\n{\\small $^{*}$ required in the app. Tick one box for single-choice questions and all that apply for multiple-choice questions.}\n\\newpage\n';
});
out += '\\end{document}\n';
writeFileSync(fileURLToPath(new URL('./survey_form.tex', import.meta.url)), out);
console.log('wrote', out.length, 'chars;', QUESTIONS.length, 'questions;', MODES.length, 'modes');
