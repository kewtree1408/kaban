// Attention is daemon-owned. Opening the inbox and refreshing it never starts a model turn.
const COMPANION_STATUS = `
<div class="companion-header" x-show="companionEnabled()" x-cloak>
  <span class="companion-duckling" :data-state="companionState()" aria-hidden="true"></span>
  <div class="companion-status">
    <span x-text="companionName()"></span>
    <span role="status" x-text="companionState()"></span>
  </div>
  <span class="companion-count" x-text="companionCounts()"></span>
</div>`;

const companionTabs = stopWhen => `
<nav class="companion-tabs" aria-label="Assistant views">
  <button type="button" x-show="companionEnabled()" x-cloak @click="companionOpenInbox()" :aria-pressed="assistantView === 'inbox'">Inbox</button>
  <button type="button" @click="assistantShowChat()" :aria-pressed="assistantView === 'thread'" x-text="companionEnabled() && companionThread() ? companionName() + ' chat' : 'Chat'"></button>
  <button type="button" @click="assistantShowHistory()" :aria-pressed="assistantView === 'history'">History</button>
  <button type="button" x-show="${stopWhen}" @click="stopAssistantTurn()">Stop</button>
</nav>`;

const COMPANION_CHAT_HINT = `
<p class="companion-chat-hint companion-note" x-show="companionEnabled() && companionThread() && !companionSnapshot?.ai_available" x-cloak x-text="companionSnapshot?.hint || 'Configure an assistant agent to ask for an explanation.'"></p>`;

// Built from the ticket payload alone, so it works without an agent. Explain
// and Send to Assistant are the only paths to a model turn, and both are clicks.
const COMPANION_BRIEF = `
<div class="companion-brief" role="region" :aria-label="'Brief for ' + (item.ticket_id || item.title || 'item')">
  <p x-show="!item.ticket_id" x-text="item.detail || 'This item names no ticket.'"></p>
  <p class="companion-note" x-show="companionBriefState(item).loading && !companionBrief(item)" role="status">Loading the ticket…</p>
  <p class="companion-brief-error" x-show="companionBriefState(item).error" role="status" x-text="companionBriefState(item).error"></p>
  <template x-if="companionBrief(item)">
    <div>
      <p class="companion-brief-status" x-text="companionBrief(item).status"></p>
      <p class="companion-brief-why" x-show="companionBrief(item).why"><span class="companion-brief-label">Why: </span><span x-text="companionBrief(item).why"></span></p>
      <div class="companion-brief-evidence">
        <span class="companion-brief-label">Evidence:</span>
        <button type="button" @click="companionOpenTicketEvidence(item, 'activity')">Activity</button>
        <button type="button" @click="companionOpenTicketEvidence(item, 'notes')">Notes</button>
        <button type="button" @click="companionOpenTicketEvidence(item, 'diff')">Changes</button>
      </div>
      <div class="companion-actions" x-show="companionSnapshot?.ai_available">
        <button type="button" class="companion-explain" @click="companionExplain(item)" :disabled="!companionCanAsk()">Explain</button>
      </div>
      <p class="companion-note" x-show="!companionOptions(item).length">No action is available for this ticket in its current state.</p>
      <label class="companion-brief-instruction" x-show="companionOptions(item).some(o => o.kind === 'assistant')">
        <span>Instruction for the agent</span>
        <textarea rows="2" x-model="companionBriefInstruction" placeholder="For example: rebase onto origin/main first."></textarea>
      </label>
      <ol class="companion-options">
        <template x-for="option in companionOptions(item)" :key="option.id">
          <li class="companion-option" :data-option="option.id">
            <span class="companion-option-label" x-text="option.label"></span>
            <label class="companion-option-stage" x-show="option.stages">
              <span>Stage</span>
              <select @change="companionBriefStage = $event.target.value">
                <template x-for="stage in option.stages || []" :key="stage"><option :value="stage" :selected="stage === companionBriefStageFor(item)" x-text="stage"></option></template>
              </select>
            </label>
            <code class="companion-option-cli" x-text="option.cli"></code>
            <p class="companion-option-message" x-show="option.kind === 'assistant'" x-text="companionHandoffText(item, option) ? 'Sends: ' + companionHandoffText(item, option) : 'Write the instruction first.'"></p>
            <div class="companion-actions">
              <button type="button" class="companion-option-run" @click="companionRunOption(item, option)" :disabled="!companionOptionReady(item, option)" x-text="option.button"></button>
              <button type="button" @click="companionCopyOption(option)" x-text="companionCopied === option.cli ? 'Copied' : 'Copy'"></button>
            </div>
            <p class="companion-note" x-show="option.kind === 'assistant' && !assistantEnabled()" x-text="assistantAgent?.hint || 'Configure an assistant agent to hand this off.'"></p>
            <p class="companion-note" x-show="option.kind === 'assistant'">Opens a new Assistant chat at its autonomy setting. Commands other than kaban, such as git, still wait for your approval.</p>
          </li>
        </template>
      </ol>
    </div>
  </template>
</div>`;

const COMPANION_INBOX = `
<section class="companion-inbox" aria-label="Shared companion inbox">
  <p class="companion-note">Reading an item does not answer a question or change a ticket. Read state is shared.</p>
  <p x-show="!companionSnapshot && !companionError" role="status">Loading attention…</p>
  <p x-show="companionSnapshot && !companionSnapshot.enabled">Observation is disabled. Saved attention remains on disk. Re-enable the companion in Assistant settings to load it.</p>
  <p x-show="companionSnapshot && companionSnapshot.health === 'degraded'" role="status" x-text="'Degraded: ' + (companionSnapshot?.error || 'Companion storage is unavailable. Read state cannot be saved.')"></p>
  <p x-show="companionError" role="status" x-text="companionError"></p>
  <div class="companion-actions">
    <button type="button" @click="companionRefresh()">Refresh</button>
    <button type="button" @click="companionCatchUp()" :disabled="!companionCanWrite()">Set changes checkpoint</button>
    <button type="button" @click="companionSend('briefing', 'Summarize current attention and recent changes.', [])" :disabled="!companionCanAsk()">Brief me</button>
  </div>
  <p class="companion-note" x-show="!companionSnapshot?.ai_available" x-text="companionSnapshot?.hint || 'Configure an assistant agent for briefings and investigations. The inbox needs no agent.'"></p>
  <p class="companion-note" x-show="companionSnapshot?.observed_at" x-text="'Last observation: ' + companionTime(companionSnapshot?.observed_at)"></p>
  <p class="companion-note">Future explanations omit inactive changes at or before this checkpoint. Read state does not change.</p>
  <p class="companion-note" x-show="companionSnapshot?.caught_up" x-text="'Changes checkpoint: ' + companionCheckpoint()"></p>
  <p x-show="companionSnapshot && !companionItems().length">No recorded attention. This is an observation history, not a complete activity log.</p>
  <ol class="companion-items">
    <template x-for="item in companionItems()" :key="item.id">
      <li :class="item.read ? 'companion-read' : ''" @click="companionBriefClick($event, item)">
        <div class="companion-item-meta">
          <span x-text="companionCondition(item)"></span>
          <span x-text="item.read ? 'Read' : 'Unread'"></span>
        </div>
        <button type="button" class="companion-ticket" @click="companionOpenTicket(item)" :disabled="!item.ticket_id" x-text="(item.ticket_id ? item.ticket_id + ': ' : '') + (item.title || item.condition)"></button>
        <p class="companion-detail" x-show="item.detail" x-text="item.detail"></p>
        <p class="companion-note" x-show="!item.active" x-text="companionInactiveReason(item)"></p>
        <p class="companion-note" x-show="item.identity_limited">Source identity is limited. Recurring questions may not be distinguishable.</p>
        <time class="companion-note" x-text="companionTime(item.changed_at || item.first_seen)"></time>
        <div class="companion-actions">
          <button type="button" @click="companionRead(item, !item.read)" :disabled="!companionCanWrite()" x-text="item.read ? 'Mark unread' : 'Mark read'"></button>
          <button type="button" class="companion-brief-toggle" @click="companionToggleBrief(item)" :aria-expanded="String(companionBriefItem === item.id)" x-text="companionBriefItem === item.id ? 'Hide brief' : 'Brief'"></button>
          <button type="button" @click="companionSend('investigation', 'Explain the recorded work and current attention for this ticket.', [item.ticket_id])" :disabled="!item.ticket_id || !companionCanAsk()">Investigate</button>
        </div>
        <template x-if="companionBriefItem === item.id">
          ${COMPANION_BRIEF}
        </template>
      </li>
    </template>
  </ol>
</section>`;

const COMPANION_EVIDENCE = `
<details class="companion-evidence" x-show="companionEnabled() && companionThread()" x-cloak>
  <summary>Captured evidence <span x-show="companionEvidence().some(e => e.outdated)">(outdated)</span></summary>
  <p class="companion-note">Explanations describe captured records. They do not update current attention or change tickets.</p>
  <p x-show="!companionEvidence().length">Capture metadata is not available.</p>
  <template x-for="(packet, index) in companionEvidence()" :key="index">
    <div class="companion-evidence-packet">
      <p x-text="'Captured: ' + companionTime(packet.captured_at || packet.capture_time || packet.observed_at)"></p>
      <p x-show="packet.outdated">Outdated: sources changed after capture.</p>
      <p x-show="packet.omissions?.length" x-text="'Omissions: ' + companionMetadata(packet.omissions)"></p>
      <p x-show="packet.sources || packet.revisions || packet.source_revisions" x-text="'Source revisions: ' + companionMetadata(packet.sources || packet.revisions || packet.source_revisions)"></p>
      <p x-show="packet.revision !== undefined" x-text="'Attention revision: ' + packet.revision"></p>
      <p x-show="packet.window_end" x-text="'Observation window: ' + companionTime(packet.window_start) + ' to ' + companionTime(packet.window_end)"></p>
    </div>
  </template>
</details>`;

function shellQuote(value) {
  return "'" + value.replaceAll("'", "'\\''") + "'";
}

export function kabanCompanion() {
  return {
    companionHeaderMarkup: COMPANION_STATUS + companionTabs('companionThread() && assistantStreaming') + COMPANION_CHAT_HINT,
    companionStatusMarkup: COMPANION_STATUS,
    companionChatHintMarkup: COMPANION_CHAT_HINT,
    companionInboxMarkup: COMPANION_INBOX,
    companionEvidenceMarkup: COMPANION_EVIDENCE,
    companionSnapshot: null,
    companionError: '',
    companionDisconnected: false,
    companionBusy: false,
    companionWriting: false,
    companionTimer: null,
    companionFocus: null,
    companionFetchPending: false,
    companionFetchPromise: null,
    companionFetchAgain: false,
    companionSeq: 0,
    companionDestroyed: false,
    companionBriefItem: null,
    companionBriefTickets: {},
    companionBriefInstruction: '',
    companionBriefStage: '',
    companionCopied: '',
    companionHandingOff: false,
    _companionBriefSeq: 0,

    async companionInit() {
      this.companionDestroyed = false;
      this.companionFocus = () => this.companionResume();
      window.addEventListener('focus', this.companionFocus);
      this.companionTimer = setInterval(this.companionFocus, 30000);
      await this.companionRefresh();
      if (!this.companionDestroyed) this._assistantDefaultInbox();
    },

    companionDestroy() {
      this.companionDestroyed = true;
      this.companionSeq++;
      clearInterval(this.companionTimer);
      this.companionTimer = null;
      if (this.companionFocus) window.removeEventListener('focus', this.companionFocus);
      this.companionFocus = null;
    },

    companionResume() {
      if (this.companionTimer === null || document.hidden || this._appDestroyed || this.needsAuth) return;
      // Focus and visibility can both signal the same return. Only an update or a write needs a follow-up read.
      if (this.companionFetchPending) return this.companionFetchPromise;
      return this.companionRefresh();
    },

    async companionRefresh({ join = false } = {}) {
      if (this.companionDestroyed) return;
      const shared = this._backgroundRead?.('companion', { join });
      if (shared) return shared.then(() => {});
      if (this.companionFetchPending) { this.companionFetchAgain = true; return this.companionFetchPromise; }
      this.companionFetchPending = true;
      this.companionFetchPromise = this._companionFetchSnapshot();
      return this.companionFetchPromise;
    },

    async _companionFetchSnapshot() {
      const seq = ++this.companionSeq;
      try {
        const res = await this._assistantFetch('/api/assistant/companion');
        const snapshot = await res.json();
        if (seq !== this.companionSeq) return;
        this._companionAdoptSnapshot(snapshot);
        if (this.companionThread() && this.assistantOpen) {
          this._loadAssistantActivity({ fresh: true });
        }
        this.companionDisconnected = false;
        this.companionError = '';
      } catch (e) {
        if (seq !== this.companionSeq) return;
        this.companionDisconnected = true;
        this.companionError = 'Disconnected. Saved attention may be stale. ' + String(e.message || e);
      } finally {
        this.companionFetchPending = false;
        if (this.companionFetchAgain && !this.companionDestroyed) {
          this.companionFetchAgain = false;
          this.companionRefresh();
        }
      }
    },

    companionEnabled() { return Boolean(this.companionSnapshot?.enabled); },
    _companionAdoptSnapshot(snapshot) {
      this.companionSnapshot = snapshot;
      if (!this.companionEnabled() && this.assistantView === 'inbox' && this.currentView !== 'assistant') this.assistantView = 'thread';
    },
    companionName() { return this.companionSnapshot?.name || 'Duckling'; },
    companionThread() { return this.assistantThread?.purpose === 'companion'; },
    companionItems() {
      return [...(this.companionSnapshot?.items || [])].sort((a, b) =>
        Number(b.active) - Number(a.active) || Number(a.read) - Number(b.read) ||
        String(b.changed_at || '').localeCompare(String(a.changed_at || '')));
    },
    companionCounts() {
      const items = this.companionSnapshot?.items || [];
      return items.filter(i => i.active).length + ' active / ' + items.filter(i => !i.read).length + ' unread';
    },
    companionState() {
      if (this.companionDisconnected) return 'disconnected';
      if (this.companionSnapshot?.health === 'degraded') return 'degraded';
      if (this.companionBusy || (this.companionThread() && this.assistantStreaming)) return 'thinking';
      if (!this.companionSnapshot?.enabled) return 'disabled';
      if ((this.companionSnapshot.items || []).some(i => i.active)) return 'needs you';
      return 'watching';
    },
    companionCondition(item) { return (item.condition || item.source || 'change').replaceAll('_', ' '); },
    companionInactiveReason(item) {
      return { completed: 'Completed', interrupted: 'Interrupted', no_longer_observed: 'No longer observed' }[item.inactive_reason] || 'No longer observed';
    },
    companionTime(value) {
      const d = value && new Date(value);
      return d && !isNaN(d.getTime()) ? d.toLocaleString() : 'not available';
    },
    companionMetadata(value) {
      if (value === undefined || value === null) return '';
      return typeof value === 'string' ? value : JSON.stringify(value);
    },
    companionCheckpoint() { return this.companionMetadata(this.companionSnapshot?.caught_up); },
    companionEvidence() {
      const evidence = this.companionThread() && this.assistantThread.evidence;
      return Array.isArray(evidence) ? evidence : (evidence ? [evidence] : []);
    },
    companionCanWrite() {
      return !!this.companionSnapshot?.enabled && !this.companionDisconnected &&
        this.companionSnapshot.health === 'ok' && !this.companionWriting;
    },
    companionCanAsk() {
      return !!(this.companionSnapshot?.enabled && this.companionSnapshot.ai_available &&
        !this.companionDisconnected && !this.companionBusy && !this.assistantSending && !this.assistantStreaming);
    },
    companionOpenInbox() {
      this.assistantViewIntent = 'inbox';
      if (!this.companionEnabled() && this.currentView !== 'assistant') return;
      this._assistantNoteScroll();
      if (this._assistantSelecting || this.assistantView !== 'inbox') {
        this._assistantSelectionSeq++;
        this._assistantRetireActivity();
        this._assistantResume();
      }
      this.assistantView = 'inbox';
      this.companionRefresh();
    },
    async companionOpenTicket(item) {
      if (!item.ticket_id) return;
      if (this.boardScoped || (this.isMobile && this.currentView === 'assistant')) {
        return this.navigateDestination({ view: 'board', ticketId: item.ticket_id });
      }
      return this._paletteOpenTicket(this.tickets.find(t => t.id === item.ticket_id) || { id: item.ticket_id });
    },
    async companionPatch(path, body) {
      if (!this.companionCanWrite()) return;
      this.companionWriting = true;
      // Ignore pre-PATCH GET results; refetch after the write to include changes saved by other devices.
      const seq = ++this.companionSeq;
      try {
        const res = await this._assistantFetch(path, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
        });
        const snapshot = await res.json();
        if (seq === this.companionSeq) { this._companionAdoptSnapshot(snapshot); this.companionError = ''; }
      } catch (e) {
        await this.companionRefresh();
        this.companionError = 'Read state was not saved. ' + String(e.message || e);
      } finally {
        this.companionWriting = false;
        if (!this.companionError) this.companionRefresh();
      }
    },
    companionRead(item, read) {
      return this.companionPatch('/api/assistant/companion/items/' + encodeURIComponent(item.id), { revision: item.revision, read });
    },
    companionCatchUp() {
      return this.companionPatch('/api/assistant/companion', { revision: this.companionSnapshot?.revision });
    },

    // --- triage brief ------------------------------------------------------

    // Read state is untouched: opening a brief reads the ticket and nothing else.
    companionToggleBrief(item) {
      if (this.companionBriefItem === item.id) {
        this.companionBriefItem = null;
        return;
      }
      this.companionBriefItem = item.id;
      this.companionBriefInstruction = '';
      this.companionBriefStage = '';
      return this._companionLoadBrief(item);
    },
    companionBriefClick(event, item) {
      if (event.target?.closest?.('button, a, input, select, textarea, label, .companion-brief')) return;
      return this.companionToggleBrief(item);
    },
    async _companionLoadBrief(item) {
      if (!item.ticket_id) return;
      const seq = ++this._companionBriefSeq;
      const prior = this.companionBriefTickets[item.id];
      const set = entry => { this.companionBriefTickets = { ...this.companionBriefTickets, [item.id]: entry }; };
      set({ ticket: prior?.ticket || null, error: '', loading: true });
      try {
        const ticket = await this.ticketRead(signal => this.readTicketJSON(this.ticketURL({ id: item.ticket_id }), signal,
          'Could not load ' + item.ticket_id + '.'));
        if (seq !== this._companionBriefSeq) return;
        if (ticket?.id !== item.ticket_id) throw new Error('The ticket lookup returned a different ticket.');
        set({ ticket, error: '', loading: false });
      } catch (e) {
        if (seq !== this._companionBriefSeq) return;
        set({ ticket: null, loading: false,
          error: e?.status === 404 ? item.ticket_id + ' no longer exists.' : String(e?.message || e) });
      }
    },
    companionBriefState(item) {
      return this.companionBriefTickets[item.id] || { ticket: null, error: '', loading: false };
    },
    companionBriefTicket(item) {
      return this.companionBriefState(item).ticket;
    },
    companionBrief(item) {
      const t = this.companionBriefTicket(item);
      if (!t) return null;
      const label = this.statusLabel(t.status);
      const ago = this.timeAgo(t.finished_at || t.updated_at);
      const status = label.charAt(0).toUpperCase() + label.slice(1) +
        (t.stage ? ' at ' + t.stage : '') + (t.attempt ? ', attempt ' + t.attempt : '') +
        (ago ? ', ' + (ago === 'just now' ? ago : ago + ' ago') : '') + '.';
      return { status, why: this._companionBriefWhy(item, t) };
    },
    _companionBriefWhy(item, t) {
      if (t.last_error) return t.last_error;
      if (item.condition === 'question' && item.detail) return item.detail;
      const last = t.history?.length ? t.history[t.history.length - 1] : null;
      if (t.status === 'human_review') {
        const summary = (t.final_summary || last?.summary || '').trim();
        if (summary) return summary.length > 300 ? summary.slice(0, 300) + '…' : summary;
      }
      if (!last) return '';
      const outcome = [last.run_outcome, last.outcome_reason, last.exit_code ? 'exit code ' + last.exit_code : '']
        .filter(Boolean).join(', ');
      return 'Last run of ' + last.stage + ': ' + (outcome || 'no outcome recorded') + '.';
    },
    async companionOpenTicketEvidence(item, tab) {
      await this.companionOpenTicket(item);
      if (this.selectedTicket?.id !== item.ticket_id) return;
      if (this.isMobile) this.mobileSwitchTab(tab);
      else this.switchTab(tab);
    },

    // Rules come from the lifecycle helpers, evaluated on the fetched ticket.
    companionOptions(item) {
      const t = this.companionBriefTicket(item);
      if (!t) return [];
      const id = t.id;
      const key = this.ticketKey(t);
      const action = this._lifecycleActionID(t);
      const moves = this._lifecycleMoveStatuses(t);
      const options = [];
      if (action === 'retry') {
        options.push({ id: 'retry', kind: 'run', command: 'retry', button: 'Run',
          label: this.lifecycleCommand(key, 'retry', t).label, cli: 'kaban retry ' + id });
      }
      const index = t.stages?.indexOf(t.stage) ?? -1;
      if (action === 'retry' && !this.isGraphTicket(t) && this.canSetStage(t) && index > 0) {
        const stages = t.stages.slice(0, index);
        options.push({ id: 'earlier-stage', kind: 'assistant', button: 'Send to Assistant', stages,
          label: 'Run again from an earlier stage',
          cli: 'kaban set-stage ' + id + ' ' + this.companionBriefStageFor(item, stages) + ' && kaban retry ' + id });
      }
      if (t.status === 'human_review' && this._lifecycleAllowed(t, this.lifecycleCommand(key, 'review', t))) {
        options.push({ id: 'rework', kind: 'run', command: 'review', button: 'Review diff in Plannotator',
          label: 'Rework with instructions', cli: 'kaban review ' + id });
      }
      if (action === 'retry' || action === 'start') {
        const instruction = this.companionBriefInstruction.trim();
        options.push({ id: 'ask-agent', kind: 'assistant', button: 'Send to Assistant',
          label: 'Ask the agent to change something',
          cli: 'kaban note ' + id + ' ' + (instruction ? shellQuote(instruction) : '"..."') +
            ' && kaban ' + (action === 'retry' ? 'retry' : 'run') + ' ' + id });
      }
      if (t.status === 'human_review' && moves.includes('done')) {
        options.push({ id: 'done', kind: 'run', command: 'move:done', button: 'Run', label: 'Mark done', cli: 'kaban done ' + id });
      }
      if (moves.includes('cancelled')) {
        options.push({ id: 'cancel', kind: 'run', command: 'cancel', button: 'Run', label: 'Cancel', cli: 'kaban move ' + id + ' cancelled' });
      }
      return options;
    },
    companionBriefStageFor(item, stages) {
      if (!stages) {
        const t = this.companionBriefTicket(item);
        const index = t?.stages?.indexOf(t.stage) ?? -1;
        stages = index > 0 ? t.stages.slice(0, index) : [];
      }
      return stages.includes(this.companionBriefStage) ? this.companionBriefStage : stages[stages.length - 1] || '';
    },
    companionHandoffText(item, option) {
      const t = this.companionBriefTicket(item);
      if (!t) return '';
      const instruction = this.companionBriefInstruction.trim();
      if (option.id === 'earlier-stage') {
        return 'For ' + t.id + ': set stage to ' + this.companionBriefStageFor(item) + ' and retry.' +
          (instruction ? ' Instruction for the agent: ' + instruction : '');
      }
      if (option.id === 'ask-agent' && instruction) {
        const run = this._lifecycleActionID(t) === 'retry' ? 'retry' : 'run it';
        return 'For ' + t.id + ': add a note for the agent, then ' + run + '. Instruction for the agent: ' + instruction;
      }
      return '';
    },
    companionOptionReady(item, option) {
      if (option.kind !== 'assistant') return !this.lifecycleBusy(this.companionBriefTicket(item));
      return this.assistantEnabled() && !this.assistantSending && !this.companionHandingOff &&
        !!this.companionHandoffText(item, option);
    },
    async companionRunOption(item, option) {
      const t = this.companionBriefTicket(item);
      if (!t || !this.companionOptionReady(item, option)) return;
      if (option.kind === 'assistant') return this.companionHandoff(item, option);
      await this.dispatchLifecycle(this.ticketKey(t), option.command, { reviewedTicket: t });
      // Success changed the ticket and any refusal means the brief was stale.
      if (this.companionBriefItem === item.id) await this._companionLoadBrief(item);
    },
    async companionHandoff(item, option) {
      const t = this.companionBriefTicket(item);
      const text = this.companionHandoffText(item, option);
      if (!t || !text || this.companionHandingOff) return;
      this.companionHandingOff = true;
      try {
        await this.assistantHandoff(text, [
          'Ticket: ' + t.id + ' (' + t.status + (t.stage ? ', stage ' + t.stage : '') + ')',
          t.title ? 'Title: ' + t.title : null,
          t.branch ? 'Branch: ' + t.branch : null,
        ]);
      } finally {
        this.companionHandingOff = false;
      }
    },
    async companionCopyOption(option) {
      try {
        await navigator.clipboard.writeText(option.cli);
        this.companionCopied = option.cli;
        setTimeout(() => { if (this.companionCopied === option.cli) this.companionCopied = ''; }, 1200);
      } catch (e) {
        this.companionError = 'Could not copy the command. ' + String(e?.message || e);
      }
    },
    // The question carries the brief so the model and the user read the same facts.
    companionExplain(item) {
      const t = this.companionBriefTicket(item);
      const brief = this.companionBrief(item);
      if (!t || !brief) return;
      const labels = this.companionOptions(item).map(o => o.label);
      const text = 'Why did ' + t.id + ' stop' + (t.stage ? ' at ' + t.stage : '') +
        ', what does the recorded evidence show, and which of these options fits: ' +
        (labels.length ? labels.join('; ') : 'none are available') + '?\n\nRecorded brief:\n' + brief.status +
        (brief.why ? '\nWhy: ' + brief.why : '');
      return this.companionSend('investigation', text, [t.id]);
    },

    async companionSend(kind, text, ticketIDs) {
      if (!this.companionCanAsk() || !text?.trim()) return;
      this.companionBusy = true;
      const sending = this._assistantStartSend();
      const requestedAt = new Date().toISOString();
      const context = this._assistantContextToken();
      let completionContext = context;
      const selectionSeq = this._assistantSelectionSeq;
      const threadID = this.assistantThread?.id;
      const draft = this.assistantDraft;
      const revision = this._assistantDraftRevision;
      const stillSelected = () => !this.companionDestroyed && this._assistantContextCurrent(context) && this._assistantSelectionSeq === selectionSeq &&
        this.assistantThread?.id === threadID;
      this.assistantError = null;
      this.companionError = '';
      try {
        const body = { kind, text: text.trim(), ticket_ids: ticketIDs || [] };
        if (kind === 'followup' && this.companionThread()) body.thread_id = this.assistantThread.id;
        const res = await this._assistantFetch('/api/assistant/companion/messages', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
        }, stillSelected);
        const thread = await res.json();
        if (!stillSelected()) {
          this.assistantLoadThreads();
          return;
        }
        if (this.assistantThread?.id !== thread.id) this.assistantEvents = [];
        const messages = thread.messages || [];
        const turn = thread.turns || ((messages[messages.length - 1]?.n || 0) + 1);
        const pending = messages.some(m => m.n === turn) ? messages : messages.concat([
          { n: turn, text: text.trim(), at: requestedAt },
        ]);
        sending.id = thread.id;
        this._assistantAdopt(thread, pending);
        completionContext = this._assistantContextToken();
        this.assistantLoadThreads();
        if (kind === 'followup' && draft.trim() === text.trim()) {
          this._assistantClearSubmittedDraft(draft, revision);
        }
        this.assistantViewIntent = 'thread';
        this.assistantView = 'thread';
        this.assistantAutonomyOpen = false;
        this.assistantNewDivider = null;
        await this._assistantResume();
        if (this._assistantContextCurrent(completionContext)) this._assistantScrollToEnd(true);
      } catch (e) {
        const error = String(e.message || e);
        if (stillSelected()) {
          this.assistantError = error;
          this.companionError = 'The explanation could not start. ' + error;
        }
      } finally {
        this._assistantFinishSend(sending);
        if (this._assistantContextCurrent(completionContext)) this.companionBusy = false;
      }
    },
  };
}
