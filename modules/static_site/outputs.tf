output "bucket_name" {
  description = "静的サイトの S3 バケット名。"
  value       = aws_s3_bucket.site.bucket
}

output "cloudfront_distribution_id" {
  description = "CloudFront ディストリビューション ID。"
  value       = aws_cloudfront_distribution.site.id
}

output "cloudfront_domain_name" {
  description = "CloudFront のデフォルトドメイン名。"
  value       = aws_cloudfront_distribution.site.domain_name
}
