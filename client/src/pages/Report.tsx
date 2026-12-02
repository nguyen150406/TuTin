import { useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAsync } from '../lib/useAsync';
import { ErrorBox, Spinner } from '../components/ui';
import { RiskReportView } from '../components/RiskReportView';

export default function Report() {
  const { id } = useParams();
  const r = useAsync(() => api(`/ai/reports/${id}`), [id]);
  if (r.loading) return <Spinner />;
  if (r.error) return <ErrorBox error={r.error} onRetry={r.reload} />;
  return <RiskReportView report={r.data} />;
}
