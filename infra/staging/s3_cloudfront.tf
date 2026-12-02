# S3 Bucket for Frontend Web SPA
resource "aws_s3_bucket" "web" {
  bucket        = "${var.project_name}-${var.environment}-web-${random_string.suffix.result}"
  force_destroy = true # Convenient cleanup for staging environment

  tags = {
    Name = "${var.project_name}-${var.environment}-web"
  }
}

resource "aws_s3_bucket_public_access_block" "web" {
  bucket = aws_s3_bucket.web.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "web" {
  bucket = aws_s3_bucket.web.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

# S3 Bucket for HR Policy & Employee Documents (Capability 3 in ADR-12)
resource "aws_s3_bucket" "documents" {
  bucket        = "${var.project_name}-${var.environment}-docs-${random_string.suffix.result}"
  force_destroy = true

  tags = {
    Name = "${var.project_name}-${var.environment}-docs"
  }
}

resource "aws_s3_bucket_public_access_block" "documents" {
  bucket = aws_s3_bucket.documents.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# SSE-KMS bằng khóa chung của staging (NFR-5.16, L1). Object cũ vẫn SSE-S3 và đọc được; object mới mã hóa KMS.
# Role API (kms:GenerateDataKey, ký presigned PUT), worker và assistant (kms:Decrypt) đã có quyền trên khóa này.
resource "aws_s3_bucket_server_side_encryption_configuration" "documents" {
  bucket = aws_s3_bucket.documents.id

  rule {
    apply_server_side_encryption_by_default {
      kms_master_key_id = aws_kms_key.main.arn
      sse_algorithm     = "aws:kms"
    }
    bucket_key_enabled = true # giảm số lần gọi KMS (chi phí)
  }
}

# CORS: chỉ PUT cho upload thẳng bằng presigned URL (FR-5.1, ADR-13); tải xuống luôn qua API (DR-06).
resource "aws_s3_bucket_cors_configuration" "documents" {
  bucket = aws_s3_bucket.documents.id

  cors_rule {
    allowed_headers = ["*"]
    allowed_methods = ["PUT"]
    allowed_origins = [
      "https://${aws_cloudfront_distribution.web.domain_name}"
    ]
    expose_headers  = ["ETag"]
    max_age_seconds = 3600
  }
}

# CloudFront Origin Access Control (OAC) for secure S3 origin access
resource "aws_cloudfront_origin_access_control" "web" {
  name                              = "${var.project_name}-${var.environment}-web-oac"
  description                       = "OAC for ${var.project_name} web SPA in ${var.environment}"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

# CloudFront Distribution for Frontend Web SPA
# CloudFront Function for SPA routing (viewer-request on default_cache_behavior)
# Rewrites extensionless client-side routes to /index.html without intercepting /api/* errors
resource "aws_cloudfront_function" "spa_rewrite" {
  name    = "${var.project_name}-${var.environment}-spa-rewrite"
  runtime = "cloudfront-js-2.0"
  comment = "Rewrite SPA routes without file extension to /index.html"
  publish = true
  code    = <<-EOT
    function handler(event) {
        var request = event.request;
        var uri = request.uri;

        // Check if the URI is a SPA path (does not contain a dot)
        if (!uri.includes('.')) {
            request.uri = '/index.html';
        }

        return request;
    }
  EOT
}

resource "aws_cloudfront_distribution" "web" {
  enabled             = true
  is_ipv6_enabled     = true
  comment             = "${var.project_name} staging frontend distribution"
  default_root_object = "index.html"
  price_class         = "PriceClass_100" # Most economical tier (US, Canada, Europe)

  origin {
    domain_name              = aws_s3_bucket.web.bucket_regional_domain_name
    origin_id                = "S3-${aws_s3_bucket.web.id}"
    origin_access_control_id = aws_cloudfront_origin_access_control.web.id
  }

  origin {
    domain_name = aws_lb.api.dns_name
    origin_id   = "alb-api"

    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "http-only"
      origin_ssl_protocols   = ["TLSv1.2"]
    }
  }

  ordered_cache_behavior {
    path_pattern     = "/api/*"
    allowed_methods  = ["DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT"]
    cached_methods   = ["GET", "HEAD", "OPTIONS"]
    target_origin_id = "alb-api"

    # Managed-CachingDisabled (4135ea2d-6df8-44a3-9df3-4b5a84be39ad)
    cache_policy_id = "4135ea2d-6df8-44a3-9df3-4b5a84be39ad"

    # Managed-AllViewerExceptHostHeader (b689b0a8-53d0-40ab-baf2-68738e2966ac)
    origin_request_policy_id = "b689b0a8-53d0-40ab-baf2-68738e2966ac"

    viewer_protocol_policy = "redirect-to-https"
    compress               = true
  }

  default_cache_behavior {
    allowed_methods  = ["GET", "HEAD", "OPTIONS"]
    cached_methods   = ["GET", "HEAD"]
    target_origin_id = "S3-${aws_s3_bucket.web.id}"

    forwarded_values {
      query_string = false
      cookies {
        forward = "none"
      }
    }

    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.spa_rewrite.arn
    }

    viewer_protocol_policy = "redirect-to-https"
    min_ttl                = 0
    default_ttl            = 3600
    max_ttl                = 86400
    compress               = true
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    cloudfront_default_certificate = true
  }

  tags = {
    Name = "${var.project_name}-${var.environment}-cf"
  }
}

# S3 Bucket Policy allowing CloudFront OAC to fetch static files
resource "aws_s3_bucket_policy" "web" {
  bucket = aws_s3_bucket.web.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "AllowCloudFrontServicePrincipalReadOnly"
        Effect = "Allow"
        Principal = {
          Service = "cloudfront.amazonaws.com"
        }
        Action   = "s3:GetObject"
        Resource = "${aws_s3_bucket.web.arn}/*"
        Condition = {
          StringEquals = {
            "AWS:SourceArn" = aws_cloudfront_distribution.web.arn
          }
        }
      }
    ]
  })
}

# ==============================================================================
# S3 Bucket for Employee Profile Files (UC1 FR-1.10, capability F3)
# ==============================================================================
resource "aws_s3_bucket" "profile_files" {
  bucket        = "${var.project_name}-${var.environment}-profile-files-${random_string.suffix.result}"
  force_destroy = true # Staging environment cleanup

  tags = {
    Name = "${var.project_name}-${var.environment}-profile-files"
  }
}

resource "aws_s3_bucket_public_access_block" "profile_files" {
  bucket = aws_s3_bucket.profile_files.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "profile_files" {
  bucket = aws_s3_bucket.profile_files.id

  rule {
    apply_server_side_encryption_by_default {
      kms_master_key_id = aws_kms_key.main.arn
      sse_algorithm     = "aws:kms"
    }
  }
}

# CORS: allow method PUT only from CloudFront distribution domain (F3, ADR-13)
resource "aws_s3_bucket_cors_configuration" "profile_files" {
  bucket = aws_s3_bucket.profile_files.id

  cors_rule {
    allowed_headers = ["*"]
    allowed_methods = ["PUT"]
    allowed_origins = [
      "https://${aws_cloudfront_distribution.web.domain_name}"
    ]
    expose_headers  = ["ETag"]
    max_age_seconds = 3600
  }
}

# Lifecycle rule: delete objects tagged with deleted=true after 30 days (UC1 FR-1.10)
resource "aws_s3_bucket_lifecycle_configuration" "profile_files" {
  bucket = aws_s3_bucket.profile_files.id

  rule {
    id     = "delete-tagged-deleted-files"
    status = "Enabled"

    filter {
      tag {
        key   = "deleted"
        value = "true"
      }
    }

    expiration {
      days = 30
    }
  }
}
