import React, { useCallback, useEffect, useState } from 'react';
import { invoke, view } from '@forge/bridge';
import ForgeReconciler, {
  Stack,
  Inline,
  Box,
  Text,
  Button,
  ButtonGroup,
  Lozenge,
  DynamicTable,
  Strong,
  SectionMessage,
  Label,
  Textfield,
  HelperMessage,
  ErrorMessage,
  Spinner
} from '@forge/react';

const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// 2027-01-06 -> 06 Jan 2027
function friendlyDate(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || 'not stated';
  const [y, m, d] = iso.split('-');
  return Number(d) + ' ' + monthNames[Number(m) - 1] + ' ' + y;
}

function currencyFormatter(currency) {
  return (value) => {
    if (value === null || value === undefined) return '—';
    const whole = Number.isInteger(Number(value));
    const n = Number(value).toLocaleString('en-US', {
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: whole ? 0 : 2
    });
    return currency === 'USD' ? '$' + n : n + ' ' + currency;
  };
}

// Any ISO date inside a sentence reads better as 15 Jan 2027 in a narrow panel.
function friendlyIn(text) {
  if (!text) return text;
  return String(text).replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (whole, y, m, d) =>
    /^(\d{4})$/.test(y) ? Number(d) + ' ' + monthNames[Number(m) - 1] + ' ' + y : whole
  );
}

const LOZENGE = {
  Approvable: 'success',
  Recommended: 'success',
  'Over budget': 'warning',
  Incomplete: 'new',
  Unpriced: 'default',
  Late: 'warning',
  Alternative: 'default'
};

function lozengeAppearance(label) {
  if (LOZENGE[label]) return LOZENGE[label];
  if (/late$/.test(label)) return 'warning';
  if (/over$/.test(label)) return 'warning';
  return 'default';
}

// The actions answer in field names, for agents. People see the labels on the form.
const FIELD_LABEL = {
  issueKey: 'The issue',
  vendor: 'Supplier',
  unitPrice: 'Unit price',
  moq: 'Minimum order quantity',
  tooling: 'Tooling / setup cost',
  freight: 'Freight',
  leadDays: 'Lead time in days',
  partNumber: 'Part number',
  quantity: 'Quantity',
  budget: 'Budget',
  requiredBy: 'Required by'
};

function readable(error) {
  const text = String(error || '');
  if (/^unitPrice is required/.test(text)) {
    return 'Unit price is needed. Ask the supplier for it; do not estimate it.';
  }
  return text.replace(/^[a-zA-Z]+/, (word) => FIELD_LABEL[word] || word);
}

function Field({ id, label, value, onChange, placeholder, helper, type }) {
  return (
    <Stack space="space.050">
      <Label labelFor={id}>{label}</Label>
      <Textfield
        id={id}
        name={id}
        type={type || 'text'}
        value={value === null || value === undefined ? '' : String(value)}
        placeholder={placeholder}
        onChange={(e) => onChange((e.target && e.target.value) || '')}
      />
      {helper ? <HelperMessage>{helper}</HelperMessage> : null}
    </Stack>
  );
}

const HEAD = {
  cells: [
    { key: 'supplier', content: 'Supplier' },
    { key: 'sum', content: 'What the order costs' },
    { key: 'total', content: 'Total' },
    { key: 'arrives', content: 'Arrives' },
    { key: 'status', content: 'Status' }
  ]
};

function daysFromDue(daysLate) {
  if (daysLate === 0) return 'on the due date';
  const n = Math.abs(daysLate);
  return n + ' day' + (n === 1 ? '' : 's') + (daysLate > 0 ? ' late' : ' early');
}

function quoteCells(row, money) {
  const b = row.breakdown || {};
  const unknown = b.landed === null || b.landed === undefined;
  const parts = [money(b.unitPrice) + ' × ' + Number(b.buyQty || 0).toLocaleString('en-US')];
  if (b.tooling) parts.push('+ ' + money(b.tooling) + ' tooling');
  if (b.freight) parts.push('+ ' + money(b.freight) + ' freight');
  const missing = b.missing && b.missing.length ? b.missing.join(' and ') + ' not stated' : 'total not stated';

  return [
    { key: 'supplier', content: <Text weight="bold">{row.vendor}</Text> },
    { key: 'sum', content: <Text>{parts.join(' ') + (unknown ? ', ' + missing : '')}</Text> },
    { key: 'total', content: <Text weight="bold">{unknown ? 'Unknown' : money(b.landed)}</Text> },
    {
      key: 'arrives',
      content: (
        <Text>{row.promiseDate ? friendlyDate(row.promiseDate) + ', ' + daysFromDue(row.daysLate) : 'Lead time not stated'}</Text>
      )
    },
    { key: 'status', content: <Lozenge appearance={lozengeAppearance(row.label)}>{row.label}</Lozenge> }
  ];
}

// One line per fact, each starting with the supplier it is about.
function supplierNotes(rows) {
  return rows.flatMap((row) =>
    [...(row.notes || []), ...(row.history || [])].map((text) => {
      const line = friendlyIn(text);
      return { vendor: row.vendor, text: line.startsWith(row.vendor) ? line.slice(row.vendor.length) : ': ' + line };
    })
  );
}

function App() {
  const [issueKey, setIssueKey] = useState(null);
  const [state, setState] = useState({ loading: true });
  const [setup, setSetup] = useState({ partNumber: '', partName: '', quantity: '', budget: '', requiredBy: '' });
  const [quote, setQuote] = useState({ vendor: '', unitPrice: '', moq: '', tooling: '', freight: '', leadDays: '', finish: '' });
  const [showQuote, setShowQuote] = useState(false);
  const [showSetup, setShowSetup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const apply = (data) => {
    setState({ loading: false, data });
    setError(null);
    if (data && data.request) {
      setSetup({
        partNumber: data.request.partNumber || '',
        partName: data.request.partName || '',
        quantity: String(data.request.quantity || ''),
        budget: data.request.budget === null ? '' : String(data.request.budget),
        requiredBy: data.request.requiredBy || ''
      });
    }
  };

  const load = useCallback(async (key) => {
    try {
      apply(await invoke('getPanelData', { issueKey: key }));
    } catch (e) {
      setState({ loading: false, failed: true });
    }
  }, []);

  useEffect(() => {
    view.getContext().then((ctx) => {
      const key = ctx.extension.issue.key;
      setIssueKey(key);
      load(key);
    });
  }, [load]);

  const run = async (name, payload) => {
    setBusy(true);
    try {
      const data = await invoke(name, Object.assign({ issueKey }, payload));
      apply(data);
      if (data && data.lastSaved && data.lastSaved.ok === false) {
        setError(readable(data.lastSaved.error));
        return false;
      }
      return true;
    } catch (e) {
      setError('That did not go through. Nothing was changed; try again.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (state.loading) {
    return (
      <Box padding="space.200">
        <Inline space="space.100" alignBlock="center">
          <Spinner size="small" />
          <Text>Reading quotes…</Text>
        </Inline>
      </Box>
    );
  }

  if (state.failed) {
    return (
      <SectionMessage appearance="error" title="Bid Desk could not read this issue">
        <Text>Reload the page. If it happens again, check that the app is still installed on this site.</Text>
      </SectionMessage>
    );
  }

  const data = state.data || {};
  const money = currencyFormatter(data.currency || (data.request && data.request.currency) || 'USD');

  // --- no purchase request yet: set it up, or load the recorded example ---------
  if (data.empty) {
    return (
      <Stack space="space.200">
        {error && !showSetup ? <ErrorMessage>{error}</ErrorMessage> : null}

        {showSetup ? (
          <Stack space="space.150">
            <Field id="partNumber" label="Part number" value={setup.partNumber} placeholder="BR-114"
              onChange={(v) => setSetup({ ...setup, partNumber: v })} />
            <Field id="partName" label="Part name" value={setup.partName} placeholder="Bracket, anodized"
              onChange={(v) => setSetup({ ...setup, partName: v })} />
            <Field id="quantity" label="Quantity" type="number" value={setup.quantity} placeholder="2000"
              onChange={(v) => setSetup({ ...setup, quantity: v })} />
            <Field id="budget" label="Budget (request currency)" type="number" value={setup.budget} placeholder="9000"
              helper="Leave blank if the request has no budget." onChange={(v) => setSetup({ ...setup, budget: v })} />
            <Field id="requiredBy" label="Required by" value={setup.requiredBy} placeholder="2027-01-20"
              helper="YYYY-MM-DD" onChange={(v) => setSetup({ ...setup, requiredBy: v })} />
            {error ? <ErrorMessage>{error}</ErrorMessage> : null}
            <ButtonGroup>
              <Button appearance="primary" isDisabled={busy} onClick={() => run('saveRequest', setup)}>
                Save purchase request
              </Button>
              <Button appearance="subtle" onClick={() => { setError(null); setShowSetup(false); }}>
                Cancel
              </Button>
            </ButtonGroup>
          </Stack>
        ) : (
          <Stack space="space.150">
            <SectionMessage appearance="information" title="Nothing recorded on this issue yet">
              <Text>
                Record the purchase request first: part number, quantity, budget and the date the
                line needs the parts. Then add each supplier quote.
              </Text>
            </SectionMessage>
            <ButtonGroup>
              <Button appearance="primary" onClick={() => setShowSetup(true)}>
                Record purchase request
              </Button>
              <Button appearance="subtle" isDisabled={busy} onClick={() => run('seedDemo')}>
                Load the sample request instead
              </Button>
            </ButtonGroup>
          </Stack>
        )}
      </Stack>
    );
  }

  const verdict = data.verdict || null;
  const verdictAppearance =
    verdict && verdict.status === 'approve'
      ? 'success'
      : verdict && verdict.status === 'budget_exception'
        ? 'warning'
        : verdict && verdict.status === 'blocked'
          ? 'error'
          : 'information';

  return (
    <Stack space="space.200">
      {data.request ? (
        <Stack space="space.025">
          <Text weight="medium">
            {data.request.partNumber || 'Part'} · {Number(data.request.quantity).toLocaleString('en-US')} units ·
            due {friendlyDate(data.request.requiredBy)}
          </Text>
          <Text size="small" color="color.text.subtle">
            Budget {data.request.budget === null ? 'not set' : money(data.request.budget)} ·
            quotes recorded {friendlyDate(data.request.quoteDate)} ·{' '}
            {(data.rows || []).length} quote{(data.rows || []).length === 1 ? '' : 's'}
          </Text>
        </Stack>
      ) : null}

      {error && !showQuote ? <ErrorMessage>{error}</ErrorMessage> : null}

      {verdict ? (
        <SectionMessage appearance={verdictAppearance} title={friendlyIn(verdict.headline)}>
          <Text>{friendlyIn(verdict.reasoning)}</Text>
        </SectionMessage>
      ) : null}

      {(data.rows || []).length > 0 ? (
        <Stack space="space.150">
          <DynamicTable
            head={HEAD}
            rows={data.rows.map((row) => ({ key: row.vendor, cells: quoteCells(row, money) }))}
          />
          <Stack space="space.050">
            {supplierNotes(data.rows).map((note) => (
              <Text key={note.vendor + note.text} size="small">
                <Strong>{note.vendor}</Strong>
                {note.text}
              </Text>
            ))}
          </Stack>
        </Stack>
      ) : (
        <Text size="small" color="color.text.subtle">
          {data.message || 'No quotes recorded yet.'}
        </Text>
      )}

      {data.trap ? (
        <SectionMessage appearance="information" title="Cheapest per unit is not the cheapest order">
          <Text size="small">{friendlyIn(data.trap)}</Text>
        </SectionMessage>
      ) : null}

      {showQuote ? (
        <Stack space="space.150">
          <Text weight="medium">Add a supplier quote</Text>
          <Field id="vendor" label="Supplier" value={quote.vendor}
            onChange={(v) => setQuote({ ...quote, vendor: v })} />
          <Field id="unitPrice" label="Unit price" type="number" value={quote.unitPrice}
            helper="Needed. Leave a field below blank if the supplier did not state it. Enter 0 if it is included."
            onChange={(v) => setQuote({ ...quote, unitPrice: v })} />
          <Field id="moq" label="Minimum order quantity" type="number" value={quote.moq} placeholder="Not stated"
            onChange={(v) => setQuote({ ...quote, moq: v })} />
          <Field id="tooling" label="Tooling / setup cost" type="number" value={quote.tooling} placeholder="Not stated"
            onChange={(v) => setQuote({ ...quote, tooling: v })} />
          <Field id="freight" label="Freight" type="number" value={quote.freight} placeholder="Not stated"
            onChange={(v) => setQuote({ ...quote, freight: v })} />
          <Field id="leadDays" label="Lead time in days" type="number" value={quote.leadDays} placeholder="Not stated"
            onChange={(v) => setQuote({ ...quote, leadDays: v })} />
          <Field id="finish" label="Finish / specification" value={quote.finish} placeholder="Not stated"
            onChange={(v) => setQuote({ ...quote, finish: v })} />
          {error ? <ErrorMessage>{error}</ErrorMessage> : null}
          <ButtonGroup>
            <Button
              appearance="primary"
              isDisabled={busy}
              onClick={async () => {
                if (!(await run('addQuote', quote))) return;
                setQuote({ vendor: '', unitPrice: '', moq: '', tooling: '', freight: '', leadDays: '', finish: '' });
                setShowQuote(false);
              }}
            >
              Save quote
            </Button>
            <Button appearance="subtle" onClick={() => { setError(null); setShowQuote(false); }}>
              Cancel
            </Button>
          </ButtonGroup>
        </Stack>
      ) : null}

      {showQuote ? null : (
        <ButtonGroup>
          <Button appearance="primary" isDisabled={busy || !verdict} onClick={() => run('postRecommendation')}>
            Post comparison
          </Button>
          <Button appearance="subtle" isDisabled={busy} onClick={() => { setError(null); setShowQuote(true); }}>
            Add a quote
          </Button>
          {data.request && data.request.sample ? (
            <Button appearance="subtle" isDisabled={busy} onClick={() => run('seedDemo')}>
              Reset sample
            </Button>
          ) : null}
        </ButtonGroup>
      )}

      {state.data && state.data.posted ? (
        <SectionMessage
          appearance={state.data.posted.ok ? 'success' : 'error'}
          title={state.data.posted.ok ? 'Comparison posted to ' + issueKey : 'Not posted'}
        >
          <Text size="small">
            {state.data.posted.ok
              ? 'The decision is recorded against ' + (state.data.posted.recorded || 'this part') +
                ', so the next request for the same part arrives with this history.'
              : state.data.posted.error}
          </Text>
        </SectionMessage>
      ) : null}
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
