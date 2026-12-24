/* Opening lines for reels. Each formula is a shape, not a script: fill the slots with something true.
   `needs` says what has to be real before the formula may be used. */

export const GOALS = {
  follow: 'Follow for more',
  comment: 'Comment a word to get something',
  save: 'Save it for later',
  share: 'Send it to someone',
  visit: 'Visit a link',
  book: 'Book or enquire',
};

const H = (id, group, pattern, example, needs, goals) => ({ id, group, pattern, example, needs, goals });

export const HOOKS = [
  // name what is going wrong
  H('not-the-reason', 'problem', 'Your {obvious thing} is not the reason {bad result}.', 'Your logo is not the reason people scroll past you.', 'You can name the real reason in the next line.', ['follow', 'save', 'comment']),
  H('leak', 'problem', 'You are losing {something valued} in {small overlooked place}.', 'You are losing customers in the first line of your bio.', 'The place is real and you show how it leaks.', ['save', 'visit', 'book']),
  H('looks-fine', 'problem', '{Thing} looks fine. That is the problem.', 'Your homepage looks fine. That is the problem.', 'You show what fine is costing them.', ['save', 'book']),
  H('wrong-order', 'problem', 'You are doing {right things} in the wrong order.', 'You are naming, designing and launching in the wrong order.', 'You give the right order before the end.', ['save', 'comment']),
  H('quiet-tax', 'problem', 'Every {repeated event} costs you {specific cost}.', 'Every unclear quote costs you a second meeting.', 'The cost is specific and you can explain it.', ['book', 'visit']),
  H('stop-one-thing', 'problem', 'Stop {common habit}. Do {one swap} instead.', 'Stop posting your services. Post the question before them.', 'The swap is something they can do today.', ['save', 'follow']),

  // turn a belief over
  H('opposite', 'belief', 'The best {thing} do the opposite of {common advice}.', 'The best small brands do the opposite of looking big.', 'You can point to real examples.', ['follow', 'share']),
  H('half-true', 'belief', '"{Popular saying}" is only half true.', '"Post every day" is only half true.', 'You finish the other half.', ['share', 'follow']),
  H('not-x-but-y', 'belief', 'You do not need {expected thing}. You need {smaller thing}.', 'You do not need a rebrand. You need one clear sentence.', 'The smaller thing really does the job.', ['book', 'save']),
  H('beginners-vs-pros', 'belief', 'Beginners {do A}. Professionals {do B}.', 'Beginners pick colours. Professionals pick who to disappoint.', 'You explain why B works.', ['follow', 'save']),
  H('overrated', 'belief', '{Popular thing} is overrated. {Plain thing} is not.', 'Viral is overrated. Remembered is not.', 'You defend it, not just say it.', ['share', 'follow']),
  H('nobody-reads', 'belief', 'Nobody {does the thing you assume}.', 'Nobody reads your second slide.', 'You show what they do instead.', ['save', 'share']),

  // start with the outcome
  H('result-first', 'result', '{Result}. Here is the one change behind it.', 'Twice the replies. Here is the one change behind it.', 'The result is yours, or sourced, with a number you can show.', ['save', 'visit', 'comment']),
  H('before-after', 'result', '{Before}. {After}. Same {constant}.', 'Ignored. Fully booked. Same service.', 'It happened, and you can say what changed.', ['book', 'visit']),
  H('without', 'result', 'How to {goal} without {dreaded cost}.', 'How to raise your prices without losing your regulars.', 'The method avoids that cost for real.', ['save', 'comment']),
  H('in-time', 'result', '{Outcome} in {honest time}.', 'A better headline in ten minutes.', 'A normal person could do it in that time.', ['save', 'comment']),
  H('one-sentence', 'result', 'One sentence that {does a job}.', 'One sentence that ends the price conversation.', 'You say the sentence in the reel.', ['save', 'share']),

  // open a gap and close it
  H('three-seconds', 'curiosity', '{Short time}. That is all you get before {consequence}.', 'Three seconds. That is all you get before they scroll.', 'You show how to use the time.', ['follow', 'save']),
  H('spot-it', 'curiosity', 'Can you see what is wrong with {thing on screen}?', 'Can you see what is wrong with this menu?', 'The thing is on screen and you answer.', ['share', 'follow']),
  H('question-under', 'curiosity', 'When {person} asks {question}, they mean {real question}.', 'When a client asks your price, they mean "will this work?"', 'It comes from conversations you have had.', ['save', 'share']),
  H('word-to-remove', 'curiosity', 'Delete this word from {place}.', 'Delete this word from your website: solutions.', 'You name the word within two lines.', ['save', 'comment']),
  H('why-they-do', 'curiosity', 'There is a reason {familiar thing} {does odd thing}.', 'There is a reason expensive menus drop the currency sign.', 'The reason is known, with a source.', ['share', 'follow']),
  H('last-line', 'curiosity', 'The part of {thing} everyone skips is the part that {result}.', 'The part of the brief everyone skips is the part that saves the project.', 'You name the part.', ['save', 'book']),

  // speak to one person
  H('if-you', 'callout', 'If you {specific situation}, this is for you.', 'If you run a clinic and hate marketing, this is for you.', 'The rest speaks only to that person.', ['book', 'follow', 'comment']),
  H('you-know-when', 'callout', 'You know that moment when {recognisable moment}?', 'You know that moment when a client goes quiet after the quote?', 'You say what to do in that moment.', ['share', 'save']),
  H('before-you', 'callout', 'Before you {costly step}, check {one thing}.', 'Before you pay for a logo, check these three things.', 'The check is useful even if they never hire you.', ['save', 'book']),
  H('dear', 'callout', '{Role}, please stop apologising for {thing}.', 'Freelancers, please stop apologising for your prices.', 'You mean it and say why.', ['share', 'follow']),

  // show the work
  H('watch-me', 'proof', 'Watch me {do the thing} in {time or steps}.', 'Watch me fix this headline in three moves.', 'You do it on screen.', ['follow', 'comment']),
  H('i-tried', 'proof', 'I {did thing} for {period}. {Honest finding}.', 'I wrote every caption by hand for a month. Two things mattered.', 'You did it. Say what you found, good or bad.', ['follow', 'save']),
  H('mistake', 'proof', 'The mistake that cost me {real cost}.', 'The mistake that cost me my first big client.', 'It is your own mistake.', ['follow', 'share']),
  H('teardown', 'proof', 'What {known thing} gets right that you can copy.', 'What airport signs get right that your website can copy.', 'The observation is accurate.', ['save', 'share']),
  H('receipt', 'proof', '{Exact number} {things}. {Number} worked.', 'Forty headlines. Four worked.', 'You counted.', ['save', 'comment']),

  // hand something over
  H('steal-this', 'give', 'Steal this {template} for {job}.', 'Steal this three-line reply for "can you do it cheaper?"', 'The whole thing is in the reel or sent on request.', ['save', 'comment']),
  H('checklist', 'give', '{Number} checks before you {step}.', 'Four checks before you publish a page.', 'Every check fits on screen.', ['save', 'comment']),
  H('say-this', 'give', 'Do not say {weak line}. Say {strong line}.', 'Do not say "we are passionate". Say what you refuse to do.', 'The strong line suits most viewers.', ['save', 'share']),
  H('two-questions', 'give', '{Number} questions that {result}.', 'Two questions that tell you if a client will pay late.', 'You ask them all.', ['save', 'share']),
];

export const HOOK_GROUPS = { problem: 'Name what is going wrong', belief: 'Turn a belief over', result: 'Start with the outcome', curiosity: 'Open a gap and close it', callout: 'Speak to one person', proof: 'Show the work', give: 'Hand something over' };

export const hookById = (id) => HOOKS.find((h) => h.id === id) || null;

/**
 * Formulas for a goal, one per group before any group repeats, so the options differ in kind.
 * `avoid` lists formulas recent reels already used; `favour` lists groups that have done well here, best first.
 */
export function suggestHooks({ goal, group, count = 6, avoid = [], favour = [] } = {}) {
  let list = HOOKS.filter((h) => (!goal || h.goals.includes(goal)) && (!group || h.group === group));
  const fresh = list.filter((h) => !avoid.includes(h.id));
  if (fresh.length >= Math.min(count, 3)) list = fresh;
  const order = [...favour.filter((g) => HOOK_GROUPS[g]), ...Object.keys(HOOK_GROUPS).filter((g) => !favour.includes(g))];
  const by = order.map((g) => list.filter((h) => h.group === g));
  const out = [];
  for (let i = 0; out.length < Math.min(count, list.length); i++) for (const g of by) if (g[i] && out.length < count) out.push(g[i]);
  return out;
}
