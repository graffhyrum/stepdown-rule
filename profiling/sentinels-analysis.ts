import { blackBoxProfile } from "./sentinels-io";

export function _profile_build_rule_context() {
	blackBoxProfile();
}

export function _profile_rule_analyze() {
	blackBoxProfile();
}

export function _profile_detect_circular_dependencies() {
	blackBoxProfile();
}

export function _profile_pipeline_run() {
	blackBoxProfile();
}
