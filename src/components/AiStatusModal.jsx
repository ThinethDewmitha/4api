import React, { useState, useEffect, useCallback } from 'react';
import {
  Cpu,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  RefreshCw,
  X,
  Play,
  ShieldCheck,
  Sparkles,
  Zap,
  Brain,
  Bot,
} from 'lucide-react';
import { getAiProvidersStatus, testAiProvider } from '../services/ai';

const PROVIDER_ICONS = {
  gemini: Sparkles,
  openai: Bot,
  groq: Zap,
  claude: Brain,
};

export default function AiStatusModal({ onClose, onRequestLogin, user }) {
  const [status, setStatus] = useState(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [statusError, setStatusError] = useState('');
  const [testResults, setTestResults] = useState({});
  const [testingMap, setTestingMap] = useState({});
  const [testingAll, setTestingAll] = useState(false);

  const loadStatus = useCallback(async () => {
    setLoadingStatus(true);
    setStatusError('');
    try {
      const data = await getAiProvidersStatus();
      setStatus(data);
    } catch (err) {
      setStatusError(err.message || 'Could not load AI engine status.');
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const runTest = async (providerId) => {
    if (!user) {
      onRequestLogin?.();
      onClose?.();
      return;
    }
    setTestingMap((prev) => ({ ...prev, [providerId]: true }));
    try {
      const result = await testAiProvider(providerId);
      setTestResults((prev) => ({ ...prev, [providerId]: result }));
    } catch (err) {
      setTestResults((prev) => ({
        ...prev,
        [providerId]: {
          provider: providerId,
          ok: false,
          latencyMs: 0,
          message: err.message || 'Test request failed.',
        },
      }));
    } finally {
      setTestingMap((prev) => ({ ...prev, [providerId]: false }));
    }
  };

  const runTestAll = async () => {
    if (!user) {
      onRequestLogin?.();
      onClose?.();
      return;
    }
    const providers = status?.providers || [];
    if (!providers.length) return;
    setTestingAll(true);
    try {
      await Promise.all(providers.map((p) => runTest(p.id)));
    } finally {
      setTestingAll(false);
    }
  };

  const providers = status?.providers || [];
  const configuredCount = status?.configuredCount || 0;
  const passedCount = Object.values(testResults).filter((r) => r?.ok).length;
  const testedCount = Object.keys(testResults).length;

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-engines-title"
      onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
    >
      <div className="modal-content glass-card modal-content--wide" style={{ maxWidth: '820px', maxHeight: '90vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px', marginBottom: '8px' }}>
          <h2 id="ai-engines-title" className="modal-title" style={{ margin: 0 }}>
            <Cpu size={22} className="modal-title-icon" />
            AI Engines &amp; Test Box
          </h2>
          <button
            type="button"
            className="btn-mini"
            onClick={onClose}
            aria-label="Close AI Engines"
            style={{ width: '32px', height: '32px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <X size={16} />
          </button>
        </div>

        <p className="modal-desc" style={{ marginBottom: '16px' }}>
          BuildX AI analyzes site photos using <strong>all configured engines in parallel</strong> and merges
          their findings into one blueprint for maximum accuracy. Add keys in{' '}
          <strong>Settings &gt; Secrets</strong> — all keys stay securely on the server.
        </p>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            padding: '12px 14px',
            borderRadius: '12px',
            border: '1px solid var(--border-subtle)',
            background: 'var(--bg-glass)',
            marginBottom: '18px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
            <ShieldCheck size={16} style={{ color: configuredCount > 0 ? 'var(--accent-emerald)' : 'var(--accent-amber)' }} />
            <span>
              <strong style={{ color: 'var(--text-primary)' }}>{configuredCount}/4</strong> configured
              {testedCount > 0 && (
                <> · <strong style={{ color: passedCount > 0 ? 'var(--accent-emerald)' : 'var(--accent-red)' }}>{passedCount}/{testedCount}</strong> passed test</>
              )}
            </span>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={loadStatus}
              disabled={loadingStatus || testingAll}
            >
              <RefreshCw size={14} className={loadingStatus ? 'spin' : ''} /> Refresh
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={runTestAll}
              disabled={loadingStatus || testingAll || !providers.length}
            >
              {testingAll ? <Loader2 size={14} className="spin" /> : <Play size={14} />}
              {user ? 'Test All 4 APIs' : 'Sign In to Test'}
            </button>
          </div>
        </div>

        {statusError && (
          <div className="modal-error" style={{ textAlign: 'left', marginBottom: '16px' }}>
            <AlertTriangle size={14} /> {statusError}
          </div>
        )}

        {loadingStatus && !providers.length ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', padding: '40px', color: 'var(--text-secondary)' }}>
            <Loader2 size={20} className="spin" />
            <span>Checking AI engine status…</span>
          </div>
        ) : (
          <div className="modal-ai-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '14px' }}>
            {providers.map((provider) => {
              const Icon = PROVIDER_ICONS[provider.id] || Cpu;
              const isTesting = Boolean(testingMap[provider.id]);
              const result = testResults[provider.id];
              const badgeColor = provider.configured ? 'var(--accent-emerald)' : 'var(--text-muted)';
              const badgeBg = provider.configured ? 'var(--accent-emerald-dim)' : 'var(--bg-glass)';

              return (
                <div
                  key={provider.id}
                  className="modal-ai-card"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '10px',
                    borderColor: result?.ok
                      ? 'var(--accent-emerald)'
                      : result && !result.ok
                        ? 'var(--accent-red)'
                        : 'var(--border-subtle)',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '6px' }}>
                      <h3 className="modal-ai-card-title" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '7px' }}>
                        <Icon size={16} />
                        {provider.name}
                        {provider.optional && (
                          <span className="modal-ai-optional">Optional</span>
                        )}
                      </h3>
                      <span
                        style={{
                          fontSize: '0.7rem',
                          fontWeight: 600,
                          padding: '2px 8px',
                          borderRadius: '999px',
                          color: badgeColor,
                          background: badgeBg,
                          border: '1px solid var(--border-subtle)',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {provider.configured ? 'Configured' : 'Not Set'}
                      </span>
                    </div>

                    <p className="modal-ai-card-desc" style={{ marginBottom: '8px' }}>
                      {provider.role}
                    </p>

                    <div style={{ fontSize: '0.75rem', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
                      Secret: <strong style={{ color: 'var(--text-secondary)' }}>{provider.envVar}</strong>
                    </div>
                  </div>

                  {result && (
                    <div
                      style={{
                        fontSize: '0.78rem',
                        padding: '8px 10px',
                        borderRadius: '8px',
                        background: result.ok ? 'var(--accent-emerald-dim)' : 'var(--accent-red-dim)',
                        color: result.ok ? 'var(--accent-emerald)' : 'var(--accent-red)',
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '7px',
                        lineHeight: 1.4,
                      }}
                    >
                      {result.ok ? <CheckCircle2 size={14} style={{ flexShrink: 0, marginTop: '2px' }} /> : <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: '2px' }} />}
                      <div>
                        <div>{result.message}</div>
                        {result.ok && result.latencyMs > 0 && (
                          <div style={{ opacity: 0.85, marginTop: '2px', fontSize: '0.72rem' }}>
                            Latency: {result.latencyMs} ms{result.model ? ` · Model: ${result.model}` : ''}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => runTest(provider.id)}
                      disabled={isTesting || testingAll}
                    >
                      {isTesting ? <Loader2 size={13} className="spin" /> : <Play size={13} />}
                      {isTesting ? 'Testing…' : 'Test API'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div
          style={{
            marginTop: '18px',
            paddingTop: '14px',
            borderTop: '1px solid var(--border-subtle)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            flexWrap: 'wrap',
            fontSize: '0.8rem',
            color: 'var(--text-muted)',
          }}
        >
          <span>Add or update secrets in <strong>Settings &gt; Secrets</strong>, then click Refresh &amp; Test.</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
