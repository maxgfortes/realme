import { t } from "/src/i18n/i18n.js";
import { signInWithEmailAndPassword } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { auth, IS_LOCAL } from "../../../config/config.js";

function nextPage() {
    const next = new URLSearchParams(location.search).get("next") || "";
    return /^\/[A-Za-z0-9_\-.]+\.html(\?[^#]*)?$/.test(next) ? next : "feed.html";
}

const FUNCTION_URL = IS_LOCAL
    ? "http://127.0.0.1:5001/ifriendmatch/southamerica-east1/createAccount"
    : "https://southamerica-east1-ifriendmatch.cloudfunctions.net/createAccount";

const form = document.querySelector(".form-area");
const steps = [...document.querySelectorAll(".step")];
const tracks = [...document.querySelectorAll(".step-track")];
const loadingOverlay = document.getElementById("loadingOverlay");

const inputEmail = document.getElementById("inputEmail");
const inputPassword = document.getElementById("inputPassword");
const inputName = document.getElementById("nome");
const inputSurname = document.getElementById("sobrenome");
const inputUsername = document.getElementById("usuario");
const inputBirthDate = document.getElementById("nascimento");
const inputGender = document.getElementById("genero");

const genderBtns = document.querySelectorAll(".gender-btn");

const errorMessageArea = document.getElementById("errorMessageArea");
const errorMessage = document.getElementById("errorMessage");

let creatingAccount = false;
let currentStep = 0;
let errorTimeout = null;
let redirecting = false;

function goToStep(index) {
    currentStep = index;

    if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
    }

    steps.forEach((step, i) => {
        step.classList.toggle("active", i === index);
        step.classList.toggle("passed", i < index);
        step.inert = i !== index;
    });

    tracks.forEach((track, i) => {
        track.classList.toggle("complete", i < index);
    });
}

function validateEmail() {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(inputEmail.value.trim());
}

function validatePassword() {
    const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,128}$/;
    return passwordRegex.test(inputPassword.value);
}

function validateName(name) {
    const nameRegex = /^[A-Za-zÀ-ÿ\s'-]{2,40}$/;
    return nameRegex.test(name);
}

function validateUsername(username) {
    const usernameRegex = /^[a-z0-9_]{3,20}$/;
    return usernameRegex.test(username);
}

function validateBirthDate(date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return false;
    }

    const birthDate = new Date(`${date}T00:00:00`);
    const today = new Date();

    if (Number.isNaN(birthDate.getTime()) || birthDate > today) {
        return false;
    }

    let age = today.getFullYear() - birthDate.getFullYear();
    const monthDifference = today.getMonth() - birthDate.getMonth();

    if (
        monthDifference < 0 ||
        (monthDifference === 0 && today.getDate() < birthDate.getDate())
    ) {
        age--;
    }

    return age >= 13;
}

function showError(message) {
    errorMessageArea.classList.add("active");
    errorMessage.textContent = message;

    clearTimeout(errorTimeout);

    errorTimeout = setTimeout(() => {
        errorMessageArea.classList.remove("active");
    }, 6000);
}

function showLoading(loading) {
    creatingAccount = loading;

    loadingOverlay.classList.toggle("active", loading);
}

function validateStepOne() {
    if (inputEmail.value.trim() === "" || inputPassword.value === "") {
        showError(t("auth.fillAll"));
        return false;
    }

    if (!validateEmail()) {
        showError(t("auth.validEmail"));
        return false;
    }

    if (!validatePassword()) {
        showError(t("auth.passwordRules"));
        return false;
    }

    return true;
}

function validateStepTwo() {
    const name = inputName.value.trim();
    const surname = inputSurname.value.trim();
    const username = inputUsername.value.trim().toLowerCase();

    if (name === "" || surname === "" || username === "") {
        showError(t("auth.fillAll"));
        return false;
    }

    if (!validateName(name)) {
        showError(t("auth.firstName"));
        return false;
    }

    if (!validateName(surname)) {
        showError(t("auth.lastName"));
        return false;
    }

    if (!validateUsername(username)) {
        showError(t("auth.usernameRules"));
        return false;
    }

    return true;
}

function validateStepThree() {
    const birthDate = inputBirthDate.value;

    if (birthDate === "") {
        showError(t("auth.fillAll"));
        return false;
    }

    if (!validateBirthDate(birthDate)) {
        showError(t("auth.minAge"));
        return false;
    }

    return true;
}

function validateStepFour() {
    if (inputGender.value === "") {
        showError(t("auth.fillAll"));
        return false;
    }

    return true;
}

const stepValidators = [
    validateStepOne,
    validateStepTwo,
    validateStepThree,
    validateStepFour
];

function nextStep() {
    if (!stepValidators[currentStep]()) {
        return;
    }

    if (currentStep < steps.length - 1) {
        goToStep(currentStep + 1);
    }
}

function previousStep() {
    if (currentStep > 0) {
        goToStep(currentStep - 1);
    }
}

async function createAccount() {

    if (creatingAccount) {
        return;
    }

    const email =
        inputEmail.value
            .trim()
            .toLowerCase();

    const password =
        inputPassword.value;

    const name =
        inputName.value.trim();

    const surname =
        inputSurname.value.trim();

    const username =
        inputUsername.value
            .trim()
            .toLowerCase();

    const birthDate =
        inputBirthDate.value;

    const gender =
        inputGender.value;

    if (
        email === "" ||
        password === "" ||
        name === "" ||
        surname === "" ||
        username === "" ||
        birthDate === "" ||
        gender === ""
    ) {
        showError(t("auth.fillAll"));

        return;
    }

    if (!validateEmail()) {
        showError(t("auth.validEmail"));

        return;
    }

    if (!validatePassword()) {
        showError(t("auth.passwordRules"));

        return;
    }

    if (!validateName(name)) {
        showError(t("auth.firstName"));

        return;
    }

    if (!validateName(surname)) {
        showError(t("auth.lastName"));

        return;
    }

    if (!validateUsername(username)) {
        showError(t("auth.usernameRules"));

        return;
    }

    if (!validateBirthDate(birthDate)) {
        showError(t("auth.minAge"));

        return;
    }

    showLoading(true);

    try {

        const response =
            await fetch(
                FUNCTION_URL,
                {
                    method: "POST",

                    headers: {
                        "Content-Type":
                            "application/json"
                    },

                    body: JSON.stringify({
                        nome: name,
                        sobrenome: surname,
                        username,
                        email,
                        senha: password,
                        nascimento: birthDate,
                        genero: gender
                    })
                }
            );

        const data =
            await response.json();

        if (!response.ok) {

            switch (data.error) {

                case "USERNAME_TAKEN":

                    showError(t("auth.usernameTaken"));

                    break;

                case "EMAIL_ALREADY_IN_USE":

                    showError(t("auth.emailTaken"));

                    break;

                case "INVALID_EMAIL":

                    showError(t("auth.validEmail"));

                    break;

                case "INVALID_BIRTH_DATE":

                    showError(t("auth.birthDate"));

                    break;

                case "INVALID_USERNAME":

                    showError(t("auth.invalidUsername"));

                    break;

                case "INVALID_NAME":

                    showError(t("auth.firstName"));

                    break;

                case "INVALID_SURNAME":

                    showError(t("auth.lastName"));

                    break;

                case "WEAK_PASSWORD":

                    showError(t("auth.passwordRules"));

                    break;

                case "UNDERAGE":

                    showError(t("auth.minAge"));

                    break;

                case "RATE_LIMITED":

                    showError(t("auth.tooMany"));

                    break;

                case "SIGNUPS_DISABLED":

                    showError(t("auth.signupsDisabled"));

                    break;

                default:

                    showError(t("auth.createFailed"));

                    break;
            }

            return;
        }

        await signInWithEmailAndPassword(
            auth,
            email,
            password
        );
        redirecting = true;
        window.location.href = nextPage();

    } catch (error) {

        console.error(
            "Create account error:",
            error
        );

        showError(t("auth.createFailed"));

    } finally {

        if (!redirecting) {
            showLoading(false);
        }
    }
}

document.querySelectorAll("[data-next]").forEach((btn) => {
    btn.addEventListener("click", nextStep);
});

document.querySelectorAll("[data-back]").forEach((btn) => {
    btn.addEventListener("click", previousStep);
});

genderBtns.forEach((btn) => {
    btn.addEventListener("click", async () => {
        if (creatingAccount) {
            return;
        }

        inputGender.value = btn.dataset.gender;

        genderBtns.forEach((other) => {
            other.classList.toggle("selected", other === btn);
        });

        const lastTrack = tracks[tracks.length - 1];
        lastTrack.classList.add("complete");

        await createAccount();

        if (!redirecting) {
            lastTrack.classList.remove("complete");
            inputGender.value = "";

            genderBtns.forEach((other) => {
                other.classList.remove("selected");
            });
        }
    });
});

form.addEventListener("submit", (event) => {
    event.preventDefault();

    if (currentStep < steps.length - 1) {
        nextStep();
    }
});

goToStep(0);