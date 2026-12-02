# GitHub Actions OIDC Provider
# Allows GitHub Actions workflow to assume role without long-lived AWS credentials
data "tls_certificate" "github" {
  url = "https://token.actions.githubusercontent.com"
}

resource "aws_iam_openid_connect_provider" "github" {
  url             = "https://token.actions.githubusercontent.com"
  client_id_list  = ["sts.amazonaws.com"]
  thumbprint_list = [data.tls_certificate.github.certificates[0].sha1_fingerprint]
}

# IAM Role assumed by GitHub Actions during CI/CD deploy pipeline
resource "aws_iam_role" "github_actions_deploy" {
  name = "${var.project_name}-${var.environment}-github-actions-deploy"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Principal = {
          Federated = aws_iam_openid_connect_provider.github.arn
        }
        Action = "sts:AssumeRoleWithWebIdentity"
        # AWS STS OIDC federation only evaluates `aud` and `sub` claims as IAM condition keys.
        # Repo uses GitHub's immutable subject format (`use_immutable_subject = true`):
        #   repo:Acerchicken@126969257/HR-Enterprise-Platform@1434416912:<context>
        # Pinning both Owner ID (126969257) and Repo ID (1434416912) prevents repo-rename or cross-owner hijacking.
        Condition = {
          StringEquals = {
            "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
          }
          StringLike = {
            "token.actions.githubusercontent.com:sub" = [
              "repo:Acerchicken@126969257/HR-Enterprise-Platform@1434416912:ref:refs/heads/dev",
              "repo:Acerchicken@126969257/HR-Enterprise-Platform@1434416912:ref:refs/heads/main",
              "repo:Acerchicken@126969257/HR-Enterprise-Platform@1434416912:ref:refs/heads/infra/*",
              "repo:Acerchicken@126969257/HR-Enterprise-Platform@1434416912:environment:staging"
            ]
          }
        }
      }
    ]
  })

  tags = {
    Name = "${var.project_name}-${var.environment}-github-actions-deploy"
  }
}

# Least-privilege policy for GitHub Actions: ECR push, App Runner deploy, ECS update, S3 sync, CloudFront invalidation
resource "aws_iam_policy" "github_actions_deploy_policy" {
  name        = "${var.project_name}-${var.environment}-gh-deploy-policy"
  description = "Scoped deploy permissions for GitHub Actions pipeline"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "ECRAuth"
        Effect = "Allow"
        Action = [
          "ecr:GetAuthorizationToken"
        ]
        Resource = "*"
      },
      {
        Sid    = "ECRPushPull"
        Effect = "Allow"
        Action = [
          "ecr:BatchCheckLayerAvailability",
          "ecr:GetDownloadUrlForLayer",
          "ecr:BatchGetImage",
          "ecr:PutImage",
          "ecr:InitiateLayerUpload",
          "ecr:UploadLayerPart",
          "ecr:CompleteLayerUpload"
        ]
        Resource = [
          aws_ecr_repository.api.arn,
          aws_ecr_repository.assistant.arn,
          aws_ecr_repository.notification.arn
        ]
      },
      {
        Sid    = "EC2NetworkDiscovery"
        Effect = "Allow"
        Action = [
          "ec2:DescribeSubnets",
          "ec2:DescribeSecurityGroups"
        ]
        Resource = "*"
      },
      {
        Sid    = "ECSDeployAndRunMigration"
        Effect = "Allow"
        Action = [
          "ecs:DescribeServices",
          "ecs:UpdateService",
          "ecs:DescribeTasks",
          "ecs:RunTask"
        ]
        Resource = [
          aws_ecs_cluster.staging.arn,
          "${aws_ecs_cluster.staging.arn}/*",
          "arn:aws:ecs:${var.aws_region}:${data.aws_caller_identity.current.account_id}:service/${aws_ecs_cluster.staging.name}/*",
          "arn:aws:ecs:${var.aws_region}:${data.aws_caller_identity.current.account_id}:task/${aws_ecs_cluster.staging.name}/*",
          aws_ecs_task_definition.worker.arn,
          "arn:aws:ecs:${var.aws_region}:${data.aws_caller_identity.current.account_id}:task-definition/${var.project_name}-${var.environment}-*"
        ]
      },
      {
        Sid    = "IAMPassRoleForECSTasks"
        Effect = "Allow"
        Action = [
          "iam:PassRole"
        ]
        Resource = [
          aws_iam_role.ecs_execution_role.arn,
          aws_iam_role.worker_task_role.arn,
          aws_iam_role.assistant_task_role.arn,
          aws_iam_role.notification_task_role.arn
        ]
      },
      {
        Sid    = "S3FrontendDeploy"
        Effect = "Allow"
        Action = [
          "s3:ListBucket",
          "s3:GetObject",
          "s3:PutObject",
          "s3:DeleteObject"
        ]
        Resource = [
          aws_s3_bucket.web.arn,
          "${aws_s3_bucket.web.arn}/*"
        ]
      },
      {
        Sid    = "CloudFrontInvalidation"
        Effect = "Allow"
        Action = [
          "cloudfront:CreateInvalidation",
          "cloudfront:GetInvalidation"
        ]
        Resource = aws_cloudfront_distribution.web.arn
      }
    ]
  })
}

resource "aws_iam_role_policy_attachment" "github_actions_attach" {
  role       = aws_iam_role.github_actions_deploy.name
  policy_arn = aws_iam_policy.github_actions_deploy_policy.arn
}
