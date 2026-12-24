import { PlanActivation } from '@/components/PlanCheckout';
import { PlanSummary } from '@/components/PlanCode';
import { Screen } from '@/components/ui';
import { restricted } from '@/components/OwnerOnly';

function PlanSettings() {
  return (
    <Screen padBottom={48}>
      <PlanSummary />
      <PlanActivation />
    </Screen>
  );
}

export default restricted(PlanSettings);
