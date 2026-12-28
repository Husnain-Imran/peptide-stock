# AWS deploy plan (Phase 4)

First real deploy of the PeptideStock API (NestJS + MySQL + Better Auth) to AWS.
Written 2026-12-14. **Prices change: check the [AWS Pricing Calculator](https://calculator.aws/) before creating anything.**

## How we learn each step

```
1. WATCH  → learn the concept from the videos / search terms below
2. GRILL  → we question each other until it's solid (questions listed per step)
3. BUILD  → do it hands-on, step by step; check it works ("Done when")
```

Rules: account safety + budget alert first. Use the AWS console first (to see the pieces), automate later. Tear down expensive pieces (RDS, ALB) when not practising for days.

About the videos: each step lists **search terms** (always works, pick something uploaded 2024 or later; the AWS console changes often) and a few **example links** found in research. Check the upload date and channel before watching. The one fully trusted long course is **freeCodeCamp's AWS Cloud Practitioner course by Andrew Brown** (free, ~14 h, CLF-C02): use it as the background "textbook" and watch only the sections a step needs.

---

## 1. Target architecture

```
                 GitHub (push to main)
                        │ GitHub Actions + OIDC (no AWS keys stored)
                        │ build image → push to ECR → run migrations → deploy
                        ▼
┌──────────────────────────── AWS region ─────────────────────────────┐
│ VPC 10.0.0.0/16  (2 Availability Zones)                              │
│                                                                      │
│  PUBLIC subnets (route to Internet Gateway)                          │
│   ┌──────────────────────────────┐                                   │
│   │ ALB  :443 HTTPS (ACM cert)    │◄── https://api.<your-domain>      │
│   │      :80  → redirect to 443   │                                   │
│   └──────────────┬───────────────┘                                   │
│                  │ only the ALB's security group may reach the app   │
│   ┌──────────────▼───────────────┐                                   │
│   │ ECS Fargate task (API :9999)  │  public IP for pulling the image │
│   │ image from ECR, logs → CW     │  (no NAT Gateway = saves ~$33/mo) │
│   └──────────────┬───────────────┘                                   │
│                  │ only the app's security group may reach :3306     │
│  PRIVATE subnets (no internet route)                                 │
│   ┌──────────────▼───────────────┐                                   │
│   │ RDS MySQL 8.4, db.t4g.micro   │  not reachable from the internet │
│   └──────────────────────────────┘                                   │
│                                                                      │
│ SSM Parameter Store (SecureString): DB_PASSWORD, BETTER_AUTH_SECRET… │
│ CloudWatch Logs (7-day retention)  ·  ECR (images)  ·  Budget alert  │
└──────────────────────────────────────────────────────────────────────┘
```

### Decisions (and why)

| Choice | Why | Alternative (later / if needed) |
|---|---|---|
| **ECS Fargate** | runs our existing Docker image, no servers to patch | EC2 (cheaper at scale, more to manage), App Runner |
| **Fargate tasks in public subnets, no NAT Gateway** | NAT costs ~$0.045/h (~$33/month per AZ) + data; tasks only need outbound access to ECR/CloudWatch/SSM. Security groups still allow inbound **only from the ALB** | private subnets + NAT, or VPC endpoints (fixed hourly cost each) |
| **RDS in private subnets** | the database must never be reachable from the internet | – |
| **SSM Parameter Store (SecureString)** for secrets | standard parameters are free; ECS injects them as env vars at start | Secrets Manager ($0.40/secret/month) when we need automatic rotation |
| **1 task to start** | Better Auth + throttler rate limits are in-memory per process (ROADMAP Phase 4 notes) | 2+ tasks after moving rate limits to DB/Redis |
| **x86 (not ARM) at first** | our image is built on a Mac; keep one architecture until CI builds it | ARM/Graviton ~20% cheaper, needs `--platform linux/arm64` builds |
| **Migrations as a one-off ECS task** before the new version starts | same idea as the `migrate` service in `compose.yaml` | run in the container start command (risky with 2+ tasks) |
| **Console first, then IaC** | see each piece once before automating it | Terraform / CDK in a later phase |

### Rough monthly cost (1 task always on, us-east-1 prices, Dec 2026, verify!)

> We build in **`ap-southeast-2` (Sydney)**, which is usually ~10–20% pricier than us-east-1. Check each pricing page for Sydney.

| Piece | Estimate | Note |
|---|---|---|
| Fargate 0.25 vCPU / 0.5 GB, x86 | ~$9 | $0.04048/vCPU-h + $0.004445/GB-h |
| ALB | ~$17–22 | $0.0225/h + $0.008/LCU-h |
| Public IPv4 (ALB ×2 AZs + 1 task) | ~$11 | $0.005/IP/h (since Feb 2024) |
| RDS MySQL db.t4g.micro single-AZ + 20 GB gp3 | ~$14–16 | check the RDS pricing page for your region |
| ECR, CloudWatch Logs, SSM | ~$1–2 | small image, 7-day log retention |
| Route 53 hosted zone (+ domain) | $0.50 (+ ~$10–15/year) | optional at first: you can use the ALB's own URL (no HTTPS cert then) |
| **Total** | **~$50–60 / month** | NAT Gateway would add ~$33+ |

**Free Tier (accounts created after 15 July 2025):** $100 credits at sign-up + up to $100 more by doing starter activities. The free plan ends after 6 months or when credits run out; credits expire 12 months after opening the account. At ~$55/month the credits cover roughly 2–4 months. Pick the **Paid plan** if the Free plan blocks a service we need (check at sign-up), and keep the budget alert on either way.

**Region: `ap-southeast-2` (Sydney).** Our account is on the Free plan in AWS's new "simplified" mode, which locks the project to one region (AWS picked Sydney). Other regions (e.g. Mumbai `ap-south-1`) need the paid plan + "advanced features" (permanent). We chose to stay on the Free plan for its safety stop. Rule: **every URL must say `ap-southeast-2`** before you create anything.

---

## 2. Steps

### Step 0. AWS basics + account safety (free)

**Watch:** freeCodeCamp Cloud Practitioner course (sections: cloud concepts, global infrastructure, billing, IAM intro).
Search: `AWS regions availability zones explained`, `AWS root user MFA best practices`, `AWS budget alert setup`, `AWS free tier 2025 credits explained`.

**Grill:**
- Region vs Availability Zone? Why do we use 2 AZs?
- Root user vs IAM user: why is root locked away after day 1?
- Does a budget alert **stop** spending? (No: it only notifies. You still have to delete things.)
- Free plan vs paid plan; what happens when credits run out?

**Build:** create the account → MFA on root → budget alerts (e.g. $5, $20, $50) → admin login via the **Team page** (settings.aws.com → Team; AWS Builder ID + MFA). IAM users can't sign in to the console in simplified mode → root only for billing/admin settings → install + configure the AWS CLI → `aws sts get-caller-identity`.
**Done when:** you sign in daily **without** root, and a test budget email arrives.

### Step 1. IAM (free)

**Watch:** search `AWS IAM users roles policies explained`, `IAM role vs user`, `least privilege IAM policy`.
Examples found: [IAM video 1](https://www.youtube.com/watch?v=vu4GjwKrRR4), [IAM video 2](https://www.youtube.com/watch?v=BSodkwWB-8s).

**Grill:**
- User vs group vs role vs policy (React analogy: role = a "permission prop" a service borrows).
- Why does an ECS task get a **role** instead of access keys?
- Task **execution** role (pull image, read SSM, write logs) vs task role (what the app itself may call).

**Build:** admin group for yourself; create `ecsTaskExecutionRole`. Read the JSON of `AmazonECSTaskExecutionRolePolicy`.
**Done when:** you can explain every line of one policy JSON.

### Step 2. VPC + security groups (VPC itself is free)

**Watch:** search `AWS VPC public private subnets explained`, `internet gateway route table`, `security group vs NACL`, `NAT gateway cost`.
Examples found: [VPC video 1](https://www.youtube.com/watch?v=OjDYn2VnSlo), [VPC video 2](https://www.youtube.com/watch?v=u8RzYz3mhQc), [VPC video 3](https://www.youtube.com/watch?v=g2JOHLHh4rI).

**Grill:**
- What makes a subnet "public"? (A route to the Internet Gateway, nothing else.)
- Security group (stateful, attached to a resource) vs NACL (stateless, attached to a subnet).
- Why do we skip the NAT Gateway, and what do we lose?
- How do "SG references SG" rules work (`app-sg` allows 9999 only from `alb-sg`)?

**Build:** VPC `10.0.0.0/16`, 2 public + 2 private subnets in 2 AZs, Internet Gateway, route tables. Security groups: `alb-sg` (80/443 from anywhere), `app-sg` (9999 from `alb-sg`), `db-sg` (3306 from `app-sg`).
**Done when:** you can draw the diagram above from memory and explain each arrow.

### Step 3. ECR: store the image (~cents)

**Watch:** search `AWS ECR push docker image tutorial`, `docker buildx platform linux/amd64`.

**Grill:** why a registry? What's an image tag, and why not only `latest`? Why does an image built on an Apple Silicon Mac need `--platform linux/amd64`?

**Build:** create repository `peptidestock-api`, log in with the CLI, build + push our `Dockerfile` image (`--platform linux/amd64`), tag it with the git commit SHA.
**Done when:** the image shows in ECR with a SHA tag.

### Step 4. RDS MySQL (main fixed cost: ~$14–16/month)

**Watch:** search `AWS RDS MySQL private subnet tutorial`, `RDS DB subnet group`, `RDS security group connect`, `RDS snapshots backups`.
Examples found: [RDS video 1](https://www.youtube.com/watch?v=bgeOIOctYSY), [RDS video 2](https://www.youtube.com/watch?v=AyIdnkq-DPE).

**Grill:** DB subnet group? Single-AZ vs Multi-AZ (and the cost)? Automated backups vs snapshots? How do you connect from your laptop to a **private** DB (you don't directly: one-off ECS task, or a temporary bastion / SSM tunnel)? Why `timezone: 'Z'` still matters.

**Build:** MySQL 8.4, `db.t4g.micro`, single-AZ, 20 GB gp3, private subnets, `db-sg`, **no public access**, 7-day backups, deletion protection on.
**Done when:** RDS is "Available" and **not** reachable from your laptop (that's the point).

### Step 5. SSM Parameter Store: the `.env` in AWS (free)

**Watch:** search `AWS SSM Parameter Store SecureString`, `ECS task definition secrets valueFrom`.

**Grill:** String vs SecureString? Why aren't secrets put in the Docker image or as plain task env values? How does ECS inject them (task **execution** role needs `ssm:GetParameters` + KMS decrypt)?

**Build:** parameters under `/peptidestock/prod/`: `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL=https://api.<domain>`, `CORS_ORIGINS`, `APP_URL`, `RETURN_INVITE_LINK=false`, `PORT=9999` (see `.env.example`).
**Done when:** every variable in `.env.example` has a production value in SSM.

### Step 6. ECS Fargate: run the API (~$9/month + IP)

**Watch:** search `AWS ECS Fargate tutorial task definition service cluster`, `ECS Fargate with load balancer`.
Examples found: [Run Docker Containers using AWS ECS Fargate with a Load Balancer](https://www.youtube.com/watch?v=bui8Jer9rek), [Hands-on: Setup AWS ECR, ECS and Fargate for NodeJS](https://www.youtube.com/watch?v=RgLt3R2A20s), [ECS video 3](https://www.youtube.com/watch?v=xCjs7qXP-mE).

**Grill:** cluster vs service vs task vs task definition (React analogy: task definition = component, task = a mounted instance, service = keeps N mounted). What happens when a task crashes? Where do logs go? Rolling deploy?

**Build:** cluster → task definition (0.25 vCPU / 0.5 GB, port 9999, secrets from SSM, `awslogs` → CloudWatch, 7-day retention) → **one-off task for migrations** (`migration:run`) → `seed:admin` once → service (desired count 1, public subnets, `app-sg`, public IP on).
**Done when:** the task stays RUNNING and the logs show `Nest application successfully started`.

### Step 7. ALB + HTTPS (ACM) + domain (~$28/month incl. IPs)

**Watch:** search `AWS application load balancer target group health check`, `ACM certificate DNS validation`, `ALB HTTP to HTTPS redirect`.
Examples found: [AWS Load Balancer HTTPS Setup with Route 53 and Certificate Manager](https://www.youtube.com/watch?v=v-2vob8wBlc), [Secure AWS ECS Apps with ALB & SSL/TLS (ACM + Route 53)](https://www.youtube.com/watch?v=a7mfpc1BWNY).

**Grill:** listener vs target group? Health check path: `/health` with a DB ping (readiness) or without (liveness)? If the DB is down, should the ALB kill tasks? Why are ACM certificates free? Why does `BETTER_AUTH_URL=https://…` turn on `Secure` cookies?

**Build:** ALB in public subnets, `alb-sg`, target group (IP type, port 9999, health check path), listener 443 (ACM cert) + 80 → 301 to 443, DNS record `api.<domain>` → ALB.
**Done when:** `curl https://api.<domain>/health` → 200, and sign-in sets a cookie with `Secure`.

### Step 8. App changes for production (code, on a branch)

From ROADMAP Phase 4 notes + the auth plan:
- [ ] `TRUST_PROXY` env (0 locally, 1 behind the ALB) instead of the hard-coded `app.set('trust proxy', 1)`.
- [ ] Better Auth real client IP: `advanced.ipAddress` / trusted proxies, so sign-in rate limits aren't one shared bucket.
- [ ] Hide DB details in the public `/health` response; decide liveness vs readiness.
- [ ] Production values: `BETTER_AUTH_URL=https://…`, real `CORS_ORIGINS`, `RETURN_INVITE_LINK=false`.
- [ ] Keep desired count at 1 until rate-limit storage is shared (DB or Redis).
- [ ] Optional: TLS for the RDS connection.

**Done when:** the full `auth-checks.http` flow passes against `https://api.<domain>`.

### Step 9. CloudWatch: logs + basic alarms (~$1/month)

**Watch:** search `AWS CloudWatch logs ECS awslogs`, `CloudWatch alarm SNS email`.

**Grill:** log group retention (why not "never expire")? Metrics vs logs? Which alarms matter first (ALB 5xx, unhealthy targets, RDS CPU/storage)?

**Build:** 7-day retention; alarms → email via SNS for unhealthy target count > 0 and ALB 5xx.
**Done when:** stopping the task triggers an alarm email.

### Step 10. CI/CD: GitHub Actions with OIDC (free for public repos / within minutes quota)

**Watch:** search `GitHub Actions OIDC AWS no access keys`, `GitHub Actions deploy ECS Fargate`.
Examples found: [GitHub Actions: Learn OpenID Connect (OIDC) and deploy securely to AWS](https://www.youtube.com/watch?v=k2Tv-EJl7V4), [OIDC video 2](https://www.youtube.com/watch?v=Yp9qVFeImEE).
Docs: GitHub "Configuring OpenID Connect in Amazon Web Services".

**Grill:** why OIDC beats access keys (short-lived credentials, nothing to leak)? What does the IAM role's trust policy restrict (repo + branch)? Order: build → test → push image → run migrations → update the service. How do you roll back (redeploy the previous image tag)?

**Build:** OIDC provider + deploy role limited to `Husnain-Imran/peptide-stock` on `main` → workflow: `pnpm build` (+ tests once Vitest exists) → build/push `:<sha>` → migration task → new task definition revision → `aws ecs update-service` → wait for stable.
**Done when:** a push to `main` deploys automatically and a bad deploy can be rolled back to the previous SHA.

---

## 3. Tear-down / pause checklist (avoid surprise bills)

- ECS service desired count → 0 (stops Fargate cost).
- RDS: stop (max 7 days, then AWS starts it again) or snapshot + delete.
- ALB: delete when not practising for a while (recreate from notes).
- Release unused Elastic/public IPs.
- Check **Billing → Bills** and **Cost Explorer** weekly.

## 4. Later (not in this phase)

- Infrastructure as code (Terraform or CDK) for everything above.
- 2+ tasks with shared rate-limit storage (DB table or Redis), autoscaling.
- Multi-AZ RDS, VPC endpoints instead of public task IPs.
- Frontend on S3 + CloudFront (ROADMAP Phase 8).
- Email sending (SES) for invite links.

## 5. Sources (research, 2026-12-14)

- AWS: [Free Tier credits + 6-month free plan](https://aws.amazon.com/about-aws/whats-new/2025/07/aws-free-tier-credits-month-free-plan/), [Free Tier terms](https://aws.amazon.com/free/terms), [Fargate pricing](https://aws.amazon.com/fargate/pricing/), [ELB pricing](https://aws.amazon.com/elasticloadbalancing/pricing/), [RDS for MySQL pricing](https://aws.amazon.com/rds/mysql/pricing/), [public IPv4 charge](https://aws.amazon.com/blogs/aws/new-aws-public-ipv4-address-charge-public-ip-insights), [choosing a secrets service](https://aws.amazon.com/blogs/security/how-to-choose-the-right-aws-service-for-managing-secrets-and-configurations)
- Course: [freeCodeCamp AWS Cloud Practitioner study course](https://www.freecodecamp.org/news/aws-certified-cloud-practitioner-study-course-pass-the-exam-with-this-free-13-hour-course/)
- Architecture/cost references: [ECS Fargate + ALB + RDS MySQL Terraform example (no NAT)](https://github.com/kefras/siwes-week13-terraform-ecs-rds), [Parameter Store vs Secrets Manager](https://cloudonaut.io/versus/secret/secrets-manager-vs-ssm-parameter-store/), [AWS free tier reference](https://github.com/costgoat/aws-free-tier)
