import React, { useCallback, useEffect, useState } from 'react';
import { invoke, view } from '@forge/bridge';
import { Text, Stack, Box, Button, Table, Head, Row, Cell } from '@forge/react';

const c = (currency) => (value) => {
  if (value === null || value === undefined) return '—';
  const n = Number(value).toLocaleString('en-US', { maximumFractionDigits: 2 });
  return currency === 'USD' ? '$' + n : n + ' ' + currency;
};

export default function App() {
  const [issueKey, setIssueKey] = useState(null);
  const [state, setState] = useState({ loading: true });

  const load = useCallback(async (key) => {
    const data = await invoke('getPanelData', { issueKey: key });
    setState({ loading: false, data });
  }, []);

  useEffect(() => {
    view.getContext().then((ctx) => {
      const key = ctx.extension.issue.key;
      setIssueKey(key);
      load(key);
    });
  }, [load]);

  const seed = async () => {
    const data = await invoke('seedDemo', { issueKey });
    setState({ loading: false, data });
  };

  const post = async () => {
    const res = await invoke('postRecommendation', { issueKey });
    setState((s) => ({ ...s, posted: res }));
  };

  if (state.loading) return <Text>Loading quotes…</Text>;

  const data = state.data || {};

  return (
    <Stack space="space.200">
      <Text>Bid Desk compares the quotes on this request on what will actually be paid and when it will arrive.</Text>

      {data.empty ? (
        <Stack space="space.100">
          <Text>{data.message || 'Nothing recorded on this issue yet.'}</Text>
          <Box>
            <Button appearance="primary" onClick={seed}>
              Load sample quotes
            </Button>
          </Box>
        </Stack>
      ) : (
        <Stack space="space.200">
          <Text>
            {data.request.partNumber} · {data.request.quantity.toLocaleString('en-US')} units · required{' '}
            {data.request.requiredBy} · budget {c(data.currency)(data.request.budget)}
          </Text>

          <Table isNumberColumnEnabled={false}>
            <Head>
              <Cell>Supplier</Cell>
              <Cell>Unit</Cell>
              <Cell>Buy qty</Cell>
              <Cell>Landed</Cell>
              <Cell>Arrives</Cell>
            </Head>
            {data.rows.map((r) => (
              <Row key={r.vendor}>
                <Cell>{r.vendor}</Cell>
                <Cell>{c(data.currency)(r.unitPrice)}</Cell>
                <Cell>{r.buyQty.toLocaleString('en-US')}</Cell>
                <Cell>{r.landed === null ? 'unknown' : c(data.currency)(r.landed)}</Cell>
                <Cell>
                  {r.promiseDate || 'not stated'}
                  {r.daysLate > 0 ? ' (+' + r.daysLate + 'd)' : ''}
                </Cell>
              </Row>
            ))}
          </Table>

          <Box>
            <Stack space="space.050">
              <Text weight="medium">{data.verdict.headline}</Text>
              <Text>{data.verdict.reasoning}</Text>
            </Stack>
          </Box>

          {data.trap ? <Text>{data.trap}</Text> : null}

          {data.rows
            .filter((r) => (r.flags && r.flags.length) || (r.conflicts && r.conflicts.length))
            .map((r) => (
              <Stack key={'note-' + r.vendor} space="space.050">
                {(r.flags || []).map((f) => (
                  <Text key={f}>{r.vendor}: {f}</Text>
                ))}
                {(r.conflicts || []).map((f) => (
                  <Text key={f}>{f}</Text>
                ))}
              </Stack>
            ))}

          <Box>
            <Button appearance="primary" onClick={post}>
              Post comparison comment
            </Button>
          </Box>

          {state.posted ? (
            <Text>
              {state.posted.ok ? 'Posted: ' + state.posted.posted : 'Not posted: ' + state.posted.error}
            </Text>
          ) : null}
        </Stack>
      )}
    </Stack>
  );
}
