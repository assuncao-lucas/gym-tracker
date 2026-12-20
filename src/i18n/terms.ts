import type { Language } from './translate'

/**
 * The terms of use and privacy that creating an account asks to accept. Changing them means a new
 * TERMS_VERSION: signed-in accounts on an older version get a pop-up asking to accept the new one.
 * A plain, short text for a small app shared among friends; not legal advice.
 */
export const TERMS_VERSION = '2026-12-20'

export interface Terms {
  title: string
  /** Sections: a heading and its paragraphs. */
  sections: { heading: string; body: string[] }[]
}

const ptBR: Terms = {
  title: 'Termos de uso e privacidade',
  sections: [
    {
      heading: 'O Pump',
      body: [
        'O Pump é um aplicativo pessoal para registrar treinos de musculação (exercícios, cargas e repetições) e de cárdio (pedaladas e corridas), compartilhado com um grupo pequeno de pessoas convidadas. Ele é oferecido como está, sem custo e sem garantias de disponibilidade.',
        'O app não substitui a orientação de um profissional de educação física ou de saúde. Você é responsável pelas cargas e exercícios que escolhe.',
      ],
    },
    {
      heading: 'Conta',
      body: [
        'Para sincronizar seus dados entre aparelhos, você pode criar uma conta com e-mail e senha. Cada cadastro é analisado e só pode ser usado depois de aprovado. Sem conta, o app funciona normalmente, com os dados apenas no seu celular.',
        'Mantenha sua senha em segredo. Uma conta pode ser suspensa em caso de uso indevido.',
      ],
    },
    {
      heading: 'Dados guardados',
      body: [
        'Com uma conta, ficam guardados no Supabase, em servidores fora do Brasil: seu e-mail, seus treinos (datas, exercícios, séries, cargas, repetições e anotações), suas rotinas e suas atividades de cárdio. Seus dados são protegidos para que outros usuários não tenham acesso a eles.',
        'Para evitar perdas, uma cópia de segurança criptografada desses dados é feita todos os dias e guardada por 30 dias no GitHub, também fora do Brasil. Só o responsável pelo app consegue abri-la. Se você excluir sua conta, seus dados saem do app na hora e das cópias em até 30 dias.',
      ],
    },
    {
      heading: 'Localização no cárdio',
      body: [
        'Durante uma pedalada ou corrida, e só nesse período, o app usa a localização do celular para medir a distância e desenhar o percurso. Sem conta, isso fica apenas no seu celular. Com uma conta, o percurso, a distância e os horários também são guardados nela.',
        'O percurso pode revelar lugares que você frequenta, como sua casa. Outros usuários não têm acesso a ele, mas o responsável pelo app, que administra o banco de dados, tecnicamente tem. O percurso não é usado nas análises descritas abaixo. Você pode excluir cada atividade quando quiser; ao apagá-la de vez na lixeira, o percurso também é apagado da sua conta.',
      ],
    },
    {
      heading: 'Uso dos dados de treino',
      body: [
        'Ao aceitar estes termos, você autoriza o uso dos seus dados de treino, de forma anonimizada, apenas para melhorar o aplicativo: por exemplo, análises de uso e desempenho, frequência de treinos e progressão de cargas. Nessas análises, nada identifica você: sem e-mail, sem nome.',
        'Seus dados não são vendidos nem usados para publicidade. O Supabase e o GitHub só os armazenam para o app; eles não são compartilhados com mais ninguém.',
      ],
    },
    {
      heading: 'Seus direitos',
      body: [
        'Você pode, a qualquer momento, excluir sua conta e todos os dados ligados a ela, em Ajustes → Excluir minha conta, ou pedir uma cópia dos seus dados à pessoa que convidou você para o app. O backup em arquivo, em Ajustes, também exporta tudo o que está no celular.',
      ],
    },
    {
      heading: 'Mudanças',
      body: [
        'Estes termos podem mudar. Quando isso acontecer, o app pede que você aceite a nova versão para continuar usando a conta.',
      ],
    },
  ],
}

const en: Terms = {
  title: 'Terms of use and privacy',
  sections: [
    {
      heading: 'Pump',
      body: [
        'Pump is a personal app for logging strength workouts (exercises, weights and reps) and cardio (bike rides and runs), shared with a small group of invited people. It is provided as is, free of charge and with no guarantee of availability.',
        'The app is not a substitute for advice from a fitness or health professional. You are responsible for the weights and exercises you choose.',
      ],
    },
    {
      heading: 'Account',
      body: [
        'To sync your data between devices, you can create an account with an e-mail address and a password. Every sign-up is reviewed and can only be used once approved. Without an account, the app works as usual, with your data only on your phone.',
        'Keep your password secret. An account may be suspended if it is misused.',
      ],
    },
    {
      heading: 'Data stored',
      body: [
        'With an account, Supabase stores, on servers outside Brazil, your e-mail address, your workouts (dates, exercises, sets, weights, reps and notes), your routines and your cardio activities. Your data is protected so that other users cannot access it.',
        'To avoid losing it, an encrypted backup of this data is made every day and kept for 30 days on GitHub, also outside Brazil. Only the person responsible for the app can open it. If you delete your account, your data leaves the app right away and the backups within 30 days.',
      ],
    },
    {
      heading: 'Location in cardio',
      body: [
        'During a bike ride or a run, and only then, the app uses your phone’s location to measure the distance and draw the route. Without an account, this stays only on your phone. With an account, the route, distance and times are also stored in it.',
        'The route may reveal places you go to, such as your home. Other users cannot access it, but the person responsible for the app, who manages the database, technically can. The route is not used in the analyses described below. You can delete each activity whenever you like; deleting it for good from the trash also erases the route from your account.',
      ],
    },
    {
      heading: 'Use of workout data',
      body: [
        'By accepting these terms, you allow your workout data to be used, in anonymised form, only to improve the app: for example, usage and performance analyses, workout frequency and weight progression. Nothing in these analyses identifies you: no e-mail, no name.',
        'Your data is not sold or used for advertising. Supabase and GitHub only store it for the app; it is not shared with anyone else.',
      ],
    },
    {
      heading: 'Your rights',
      body: [
        'At any time, you can delete your account and all data linked to it, in Settings → Delete my account, or ask the person who invited you to the app for a copy of your data. The backup file in Settings also exports everything on your phone.',
      ],
    },
    {
      heading: 'Changes',
      body: ['These terms may change. When they do, the app asks you to accept the new version to keep using your account.'],
    },
  ],
}

const fr: Terms = {
  title: 'Conditions d’utilisation et confidentialité',
  sections: [
    {
      heading: 'Pump',
      body: [
        'Pump est une application personnelle pour noter ses séances de musculation (exercices, charges et répétitions) et de cardio (sorties à vélo et courses), partagée avec un petit groupe de personnes invitées. Elle est fournie telle quelle, gratuitement et sans garantie de disponibilité.',
        'L’application ne remplace pas les conseils d’un professionnel du sport ou de la santé. Vous êtes responsable des charges et des exercices que vous choisissez.',
      ],
    },
    {
      heading: 'Compte',
      body: [
        'Pour synchroniser vos données entre appareils, vous pouvez créer un compte avec une adresse e-mail et un mot de passe. Chaque inscription est examinée et ne peut être utilisée qu’après approbation. Sans compte, l’application fonctionne normalement, avec vos données uniquement sur votre téléphone.',
        'Gardez votre mot de passe secret. Un compte peut être suspendu en cas d’usage abusif.',
      ],
    },
    {
      heading: 'Données conservées',
      body: [
        'Avec un compte, Supabase conserve, sur des serveurs situés hors du Brésil, votre adresse e-mail, vos séances (dates, exercices, séries, charges, répétitions et notes), vos programmes et vos activités de cardio. Vos données sont protégées afin que les autres utilisateurs n’y aient pas accès.',
        'Pour éviter toute perte, une copie de sauvegarde chiffrée de ces données est faite chaque jour et conservée 30 jours sur GitHub, également hors du Brésil. Seule la personne responsable de l’application peut l’ouvrir. Si vous supprimez votre compte, vos données quittent l’application immédiatement et les copies sous 30 jours.',
      ],
    },
    {
      heading: 'Localisation pendant le cardio',
      body: [
        'Pendant une sortie à vélo ou une course, et seulement à ce moment-là, l’application utilise la position de votre téléphone pour mesurer la distance et dessiner le parcours. Sans compte, ces données restent uniquement sur votre téléphone. Avec un compte, le parcours, la distance et les horaires y sont aussi conservés.',
        'Le parcours peut révéler des lieux que vous fréquentez, comme votre domicile. Les autres utilisateurs n’y ont pas accès, mais la personne responsable de l’application, qui administre la base de données, y a techniquement accès. Le parcours n’est pas utilisé dans les analyses décrites ci-dessous. Vous pouvez supprimer chaque activité quand vous le souhaitez ; la supprimer définitivement de la corbeille efface aussi le parcours de votre compte.',
      ],
    },
    {
      heading: 'Utilisation des données d’entraînement',
      body: [
        'En acceptant ces conditions, vous autorisez l’utilisation de vos données d’entraînement, sous forme anonymisée, uniquement pour améliorer l’application : par exemple des analyses d’usage et de performance, la fréquence des séances et la progression des charges. Rien dans ces analyses ne vous identifie : ni e-mail, ni nom.',
        'Vos données ne sont ni vendues ni utilisées à des fins publicitaires. Supabase et GitHub ne font que les stocker pour l’application ; elles ne sont partagées avec personne d’autre.',
      ],
    },
    {
      heading: 'Vos droits',
      body: [
        'Vous pouvez à tout moment supprimer votre compte et toutes les données qui y sont liées, dans Réglages → Supprimer mon compte, ou demander une copie de vos données à la personne qui vous a invité dans l’application. La sauvegarde en fichier, dans Réglages, exporte aussi tout ce qui se trouve sur votre téléphone.',
      ],
    },
    {
      heading: 'Modifications',
      body: [
        'Ces conditions peuvent changer. Dans ce cas, l’application vous demande d’accepter la nouvelle version pour continuer à utiliser votre compte.',
      ],
    },
  ],
}

const es: Terms = {
  title: 'Términos de uso y privacidad',
  sections: [
    {
      heading: 'Pump',
      body: [
        'Pump es una aplicación personal para registrar entrenamientos de fuerza (ejercicios, pesos y repeticiones) y de cardio (salidas en bici y carreras), compartida con un grupo pequeño de personas invitadas. Se ofrece tal cual, gratis y sin garantía de disponibilidad.',
        'La aplicación no sustituye el consejo de un profesional del deporte o de la salud. Tú eres responsable de los pesos y ejercicios que eliges.',
      ],
    },
    {
      heading: 'Cuenta',
      body: [
        'Para sincronizar tus datos entre dispositivos, puedes crear una cuenta con un correo y una contraseña. Cada registro se revisa y solo puede usarse después de ser aprobado. Sin cuenta, la aplicación funciona con normalidad, con tus datos solo en tu teléfono.',
        'Mantén tu contraseña en secreto. Una cuenta puede suspenderse en caso de uso indebido.',
      ],
    },
    {
      heading: 'Datos guardados',
      body: [
        'Con una cuenta, Supabase guarda, en servidores fuera de Brasil, tu correo, tus entrenamientos (fechas, ejercicios, series, pesos, repeticiones y notas), tus rutinas y tus actividades de cardio. Tus datos están protegidos para que otros usuarios no puedan acceder a ellos.',
        'Para evitar pérdidas, cada día se hace una copia de seguridad cifrada de estos datos, que se guarda 30 días en GitHub, también fuera de Brasil. Solo la persona responsable de la aplicación puede abrirla. Si eliminas tu cuenta, tus datos salen de la aplicación al instante y de las copias en un máximo de 30 días.',
      ],
    },
    {
      heading: 'Ubicación en el cardio',
      body: [
        'Durante una salida en bici o una carrera, y solo entonces, la aplicación usa la ubicación de tu teléfono para medir la distancia y dibujar el recorrido. Sin cuenta, esto queda solo en tu teléfono. Con una cuenta, el recorrido, la distancia y los horarios también se guardan en ella.',
        'El recorrido puede revelar lugares que frecuentas, como tu casa. Otros usuarios no tienen acceso a él, pero la persona responsable de la aplicación, que administra la base de datos, técnicamente sí. El recorrido no se usa en los análisis descritos abajo. Puedes eliminar cada actividad cuando quieras; al eliminarla para siempre de la papelera, el recorrido también se borra de tu cuenta.',
      ],
    },
    {
      heading: 'Uso de los datos de entrenamiento',
      body: [
        'Al aceptar estos términos, autorizas el uso de tus datos de entrenamiento, de forma anonimizada, solo para mejorar la aplicación: por ejemplo, análisis de uso y rendimiento, frecuencia de entrenamientos y progresión de pesos. Nada en esos análisis te identifica: ni correo, ni nombre.',
        'Tus datos no se venden ni se usan para publicidad. Supabase y GitHub solo los almacenan para la aplicación; no se comparten con nadie más.',
      ],
    },
    {
      heading: 'Tus derechos',
      body: [
        'En cualquier momento puedes eliminar tu cuenta y todos los datos vinculados a ella, en Ajustes → Eliminar mi cuenta, o pedir una copia de tus datos a la persona que te invitó a la aplicación. La copia de seguridad en archivo, en Ajustes, también exporta todo lo que hay en tu teléfono.',
      ],
    },
    {
      heading: 'Cambios',
      body: ['Estos términos pueden cambiar. Cuando eso ocurra, la aplicación te pedirá que aceptes la nueva versión para seguir usando tu cuenta.'],
    },
  ],
}

export const TERMS: Record<Language, Terms> = { 'pt-BR': ptBR, en, fr, es }
