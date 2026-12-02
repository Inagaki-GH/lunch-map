output "cloudfront_distribution_id" {
  description = "CloudFront ディストリビューション ID。"
  value       = module.site.cloudfront_distribution_id
}

output "cloudfront_url" {
  description = "静的サイトの CloudFront URL。"
  value       = "https://${module.site.cloudfront_domain_name}"
}

output "site_bucket_name" {
  description = "静的サイトの S3 バケット名。"
  value       = module.site.bucket_name
}
