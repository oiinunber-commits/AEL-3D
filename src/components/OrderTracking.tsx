import type { OrderRow } from '../lib/types';
import { ORDER_STATUS_LABELS } from '../lib/types';
import { IconCheck } from './icons';

const STEPS: OrderRow['status'][] = ['novo', 'preparando', 'pronto', 'entregue'];

/** Acompanhamento visual do pedido em etapas (recebido → entregue). */
export default function OrderTracking({ status }: { status: OrderRow['status'] }) {
  if (status === 'cancelado') {
    return <p className="order-cancelled">Este pedido foi cancelado pela loja.</p>;
  }
  const current = STEPS.indexOf(status);
  return (
    <div className="order-steps" role="img" aria-label={`Status do pedido: ${ORDER_STATUS_LABELS[status]}`}>
      {STEPS.map((step, i) => (
        <div key={step} className={`order-step${i < current ? ' done' : ''}${i === current ? ' current' : ''}`}>
          <span className="order-step-dot">{i < current ? <IconCheck size={13} /> : i + 1}</span>
          <span className="order-step-label">{ORDER_STATUS_LABELS[step]}</span>
        </div>
      ))}
    </div>
  );
}
