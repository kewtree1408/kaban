class Kaban < Formula
  desc "Agent orchestration daemon — multi-stage pipelines with git worktree isolation"
  homepage "https://github.com/kewtree1408/kaban"
  license "Apache-2.0"

  url "https://github.com/kewtree1408/kaban.git",
      tag: "v0.42.0",
      revision: "34a6de4bcba87c31c49b451725f4aac91477999f",
      using: :git
  head "https://github.com/kewtree1408/kaban.git", branch: "main", using: :git

  depends_on "go" => :build

  def install
    args = build.head? ? [] : ["VERSION=#{version}"]
    system "make", "build", *args
    bin.install "kaban"
  end

  service do
    run [opt_bin/"kaban", "start"]
    keep_alive false
    log_path var/"log/kaban.log"
    error_log_path var/"log/kaban.log"
    environment_variables PATH: std_service_path_env
  end

  test do
    assert_match "Usage: kaban", shell_output("#{bin}/kaban --help")
  end
end
