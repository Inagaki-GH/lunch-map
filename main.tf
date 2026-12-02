module "site" {
  source = "./modules/static_site"

  bucket_name = local.site_bucket_name
}
