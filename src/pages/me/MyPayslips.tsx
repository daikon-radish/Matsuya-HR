import { Link } from 'react-router-dom';
import LoadError from '../../components/LoadError';
import { useAuth } from '../../lib/auth';
import { formatMonth } from '../../lib/dates';
import { fmtMoney, useLoad } from '../../lib/data';
import { t } from '../../lib/i18n';
import { must, supabase } from '../../lib/supabase';
import type { Payslip } from '../../lib/types';

export default function MyPayslips() {
  const { employee } = useAuth();
  const slips = useLoad(async () => {
    if (!employee) return [];
    return must(
      await supabase.from('payslips').select('*').eq('employee_id', employee.id).eq('status', 'finalized').order('year', { ascending: false }).order('month', { ascending: false }),
    ) as Payslip[];
  }, [employee?.id]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t('My payslips')}</h1>
          <p>{t('Open a payslip to print it or save it as a PDF.')}</p>
        </div>
      </div>
      <div className="card">
        <LoadError from={[slips]} />
        <div className="table-wrap">
          <table className="table stack-table">
            <thead>
              <tr><th>{t('Month')}</th><th className="num">{t('Total earnings')}</th><th className="num">{t('CPF (you)')}</th><th className="num">{t('Net pay')}</th><th><span className="sr">{t('Actions')}</span></th></tr>
            </thead>
            <tbody>
              {(slips.data ?? []).map((p) => (
                <tr key={p.id}>
                  <td className="lead"><strong>{formatMonth(p.year, p.month)}</strong></td>
                  <td className="num" data-label={t('Total earnings')}>{fmtMoney(p.result.totalEarnings)}</td>
                  <td className="num" data-label={t('CPF (you)')}>{fmtMoney(p.result.cpf.employee)}</td>
                  <td className="num" data-label={t('Net pay')}><strong>{fmtMoney(p.net)}</strong></td>
                  <td className="right acts"><Link className="btn btn-sm" to={`/payslip/${p.id}`}>{t('View / PDF')}</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
          {!slips.loading && !slips.data?.length && <div className="empty">{t('No payslips yet.')}</div>}
        </div>
      </div>
    </>
  );
}
