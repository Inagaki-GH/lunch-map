provider "aws" {
  profile = local.profile
  region  = local.region

  default_tags {
    tags = {
      ManagedBy     = "Terraform"
      GitRepository = "lunch-map"
    }
  }
}
