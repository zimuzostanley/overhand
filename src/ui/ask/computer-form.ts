import { cancelLink, invited, label, paired, programs, readLink, remember, request, type Computer, type Program } from './computer.ts';

export function computerForm(selected: Computer | undefined, save: (computer: Computer) => void, refused = '') {
  const form = document.createElement('div');
  form.className = 'group computer';
  form.innerHTML = `
    <p class="note">Use your signed-in account. Your question and the cards shown here go through your computer to the selected service.</p>
    <div class="setup">
      <p class="note"><a href="https://overlearn.overboard.workers.dev/overlearn-local.mjs" rel="noreferrer">Download the helper</a> on your computer. Sign in with <code>codex login</code> or <code>claude auth login</code>. With Node.js 22 or later, run <code>node overlearn-local.mjs</code> in the download folder and open the Overhand link in Chrome.</p>
      <input type="text" aria-label="Computer setup link" placeholder="Setup link or Tailscale name" autocomplete="off" autocapitalize="off" spellcheck="false">
    </div>
    <p class="note target"></p>
    <div class="choice" role="group" aria-label="Computer program"></div>
    <p class="note" role="status"></p>
    <button type="button" class="small forget">Disconnect computer</button>`;
  const field = form.querySelector('input')!;
  const setup = form.querySelector<HTMLElement>('.setup')!;
  const target = form.querySelector<HTMLElement>('.target')!;
  const status = form.querySelector<HTMLElement>('[role=status]')!;
  const choices = form.querySelector<HTMLElement>('[role=group]')!;
  const forget = form.querySelector<HTMLButtonElement>('.forget')!;
  let pending: AbortController | undefined;
  let computer = invited() || paired();
  const show = (message: string, problem = false) => {
    status.classList.toggle('problem', problem);
    status.textContent = message;
  };
  function draw() {
    const address = computer || readLink(field.value);
    setup.hidden = !!computer;
    target.textContent = address ? 'Only continue if you recognise ' + label(address) + '. Allow local network access if prompted.' : '';
    forget.hidden = !computer;
    forget.textContent = invited() ? 'Cancel setup' : 'Disconnect computer';
    for (const button of choices.querySelectorAll('button'))
      button.setAttribute('aria-pressed', String(!!address && address === paired() && selected === button.value));
  }
  async function choose(program: Program) {
    const address = computer || readLink(field.value);
    if (!address) {
      field.focus();
      return show('Open the setup link or paste it here first.', true);
    }
    pending?.abort();
    const check = pending = new AbortController();
    show('Checking ' + programs[program] + '…');
    try {
      await request(address, program, check.signal);
      if (check.signal.aborted || !form.isConnected) return;
      remember(address);
      computer = address;
      field.value = '';
      selected = program;
      draw();
      show(programs[program] + ' is ready.');
      save(program);
    } catch (error) {
      if (!check.signal.aborted && form.isConnected)
        show(error instanceof Error ? error.message : 'Could not check this computer.', true);
    }
  }
  for (const program of Object.keys(programs) as Program[]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.value = program;
    button.textContent = programs[program];
    button.onclick = () => void choose(program);
    choices.append(button);
  }
  field.oninput = () => {
    pending?.abort();
    show('');
    draw();
  };
  field.onkeydown = (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      choices.querySelector('button')?.focus();
    }
  };
  forget.onclick = () => {
    pending?.abort();
    if (invited()) cancelLink();
    else {
      remember('');
      selected = 'disconnected';
      save(selected);
    }
    computer = paired();
    show('');
    draw();
  };
  draw();
  if (refused) show(refused, true);
  return form;
}
