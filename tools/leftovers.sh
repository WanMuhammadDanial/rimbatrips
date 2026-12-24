#!/usr/bin/env bash
# What is still there, and what costs money by the hour?   bash tools/leftovers.sh
set -uo pipefail
region=${AWS_REGION:-$(aws configure get region)}; region=${region:?Set AWS_REGION}
found=0 broken=0
show() {   # title, price, command...
  local title=$1 price=$2 out; shift 2
  if ! out=$("$@" --region "$region" --output text 2>&1); then echo "  ?   $title: could not check (${out##*: })"; broken=1; return; fi
  [[ -z $out || $out == None ]] || { found=1; echo "  !!  $title, $price:"; tr '\t' '\n' <<<"$out" | sed 's/^/        /'; }
}
echo "Billed by the hour in $region:"
show "NAT Gateways" "about \$33 a month each" aws ec2 describe-nat-gateways --filter Name=state,Values=available,pending --query 'NatGateways[].NatGatewayId'
show "Load balancers" "about \$24 a month each" aws elbv2 describe-load-balancers --query 'LoadBalancers[].LoadBalancerName'
show "Databases (RDS)" "about \$14 a month or more" aws rds describe-db-instances --query 'DBInstances[].DBInstanceIdentifier'
show "Servers (EC2)" "about \$10 a month or more" aws ec2 describe-instances --filters Name=instance-state-name,Values=running,pending,stopped --query 'Reservations[].Instances[].InstanceId'
show "Unused disks" "about \$0.08 per GB a month" aws ec2 describe-volumes --filters Name=status,Values=available --query 'Volumes[].VolumeId'
show "Fixed public addresses" "\$3.65 a month each" aws ec2 describe-addresses --query 'Addresses[].PublicIp'
show "Secrets" "\$0.40 a month each" aws secretsmanager list-secrets --query 'SecretList[].Name'
for c in $(aws ecs list-clusters --region "$region" --query 'clusterArns[]' --output text 2>/dev/null); do
  [[ $c == None ]] || show "Containers in ${c##*/}" "about \$13 a month each" aws ecs list-tasks --cluster "$c" --query 'taskArns[]'
done
echo "Stacks (fine if you know them):"
aws cloudformation list-stacks --region "$region" --query "StackSummaries[?StackStatus!='DELETE_COMPLETE'].[StackName,StackStatus]" --output text 2>/dev/null | sed 's/^/      /'
((broken)) && { echo "Some checks did not run, so this is not a clean result."; exit 2; }
((found)) && { echo "Delete what you do not need."; exit 1; }
echo "Nothing is billed by the hour. Other Regions were not checked."
