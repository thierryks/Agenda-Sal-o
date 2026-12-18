import { PlanCodeHelp } from '@/components/PlanCodeHelp';
import { PlanSummary, RedeemCodeForm } from '@/components/PlanCode';
import { Screen } from '@/components/ui';
import { restricted } from '@/components/OwnerOnly';

function PlanSettings() {
  return (
    <Screen padBottom={48}>
      <PlanSummary />
      <RedeemCodeForm />
      <PlanCodeHelp />
    </Screen>
  );
}

export default restricted(PlanSettings);
